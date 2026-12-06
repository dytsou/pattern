import { describe, expect, it } from "vitest";
import {
  jwkThumbprint,
  MemoryReplayStore,
  verifyDpopRequest,
  verifyProof,
  type EcPublicJwk,
} from "../dpop/index.js";
import { toBase64Url } from "../dpop/jwk.js";
import { createPattern } from "../pattern.js";
import { TEST_SECRET } from "./helpers/secret.js";

const GET_ALL = [{ method: "GET" as const, path: "/**" }];
const NOW_MS = 1_800_000_000_000;
const NOW_S = NOW_MS / 1000;
const URL_A = "https://api.example.com/docs/a";
const encoder = new TextEncoder();

type Key = { privateKey: CryptoKey; jwk: EcPublicJwk };

async function newKey(): Promise<Key> {
  const pair = (await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const exported = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as {
    x: string;
    y: string;
  };
  return {
    privateKey: pair.privateKey,
    jwk: { kty: "EC", crv: "P-256", x: exported.x, y: exported.y },
  };
}

async function hashOf(text: string): Promise<string> {
  return toBase64Url(
    new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text))),
  );
}

async function signJws(
  key: CryptoKey,
  header: object,
  payload: object,
): Promise<string> {
  const h = toBase64Url(encoder.encode(JSON.stringify(header)));
  const p = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(
    await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      encoder.encode(`${h}.${p}`),
    ),
  );
  return `${h}.${p}.${toBase64Url(sig)}`;
}

type ProofOpts = {
  method?: string;
  url?: string;
  token: string;
  iat?: number;
  jti?: string;
  ath?: string;
  htm?: string;
  htu?: string;
  typ?: string;
  alg?: string;
  jwk?: unknown;
};

async function proofFor(key: Key, opts: ProofOpts): Promise<string> {
  const url = opts.url ?? URL_A;
  return signJws(
    key.privateKey,
    {
      typ: opts.typ ?? "dpop+jwt",
      alg: opts.alg ?? "ES256",
      jwk: opts.jwk ?? key.jwk,
    },
    {
      jti: opts.jti ?? crypto.randomUUID(),
      htm: opts.htm ?? opts.method ?? "GET",
      htu: opts.htu ?? url,
      iat: opts.iat ?? NOW_S,
      ath: opts.ath ?? (await hashOf(opts.token)),
    },
  );
}

async function boundToken(key: Key, exp = NOW_S + 3600) {
  const pattern = await createPattern({ secret: TEST_SECRET });
  const jkt = await jwkThumbprint(key.jwk);
  const { token } = await pattern.mintRoot({
    grants: GET_ALL,
    kind: "access",
    cnf: { jkt },
    exp,
  });
  return { pattern, token };
}

function request(
  token: string,
  proof: string | null,
  url = URL_A,
  method = "GET",
) {
  const headers = new Headers({ Authorization: `DPoP ${token}` });
  if (proof !== null) headers.set("DPoP", proof);
  return new Request(url, { method, headers });
}

describe("verifyDpopRequest", () => {
  it("accepts a bound token with a fresh proof and reports the key thumbprint", async () => {
    const key = await newKey();
    const { pattern, token } = await boundToken(key);
    const proof = await proofFor(key, { token });
    const result = await verifyDpopRequest(request(token, proof), {
      pattern,
      replay: new MemoryReplayStore(() => NOW_S),
      now: () => NOW_MS,
    });
    expect(result).toMatchObject({
      ok: true,
      jkt: await jwkThumbprint(key.jwk),
    });
  });

  it("rejects a Bearer token, because the scheme must be DPoP", async () => {
    const key = await newKey();
    const { pattern, token } = await boundToken(key);
    const req = new Request(URL_A, {
      headers: {
        Authorization: `Bearer ${token}`,
        DPoP: await proofFor(key, { token }),
      },
    });
    const result = await verifyDpopRequest(req, {
      pattern,
      replay: new MemoryReplayStore(),
      now: () => NOW_MS,
    });
    expect(result).toEqual({ ok: false, reason: "missing_token" });
  });

  it("rejects a token without a confirmation claim", async () => {
    const key = await newKey();
    const pattern = await createPattern({ secret: TEST_SECRET });
    const { token } = await pattern.mintRoot({
      grants: GET_ALL,
      kind: "access",
    });
    const proof = await proofFor(key, { token });
    const result = await verifyDpopRequest(request(token, proof), {
      pattern,
      replay: new MemoryReplayStore(),
      now: () => NOW_MS,
    });
    expect(result).toEqual({ ok: false, reason: "not_bound" });
  });

  it("rejects a request with no DPoP header", async () => {
    const key = await newKey();
    const { pattern, token } = await boundToken(key);
    const result = await verifyDpopRequest(request(token, null), {
      pattern,
      replay: new MemoryReplayStore(),
      now: () => NOW_MS,
    });
    expect(result).toEqual({ ok: false, reason: "missing_proof" });
  });

  it("rejects a proof made for another method", async () => {
    const key = await newKey();
    const { pattern, token } = await boundToken(key);
    const proof = await proofFor(key, { token, method: "POST" });
    const result = await verifyDpopRequest(
      request(token, proof, URL_A, "GET"),
      { pattern, replay: new MemoryReplayStore(), now: () => NOW_MS },
    );
    expect(result).toEqual({ ok: false, reason: "proof_mismatch" });
  });

  it("rejects a proof made for another URL", async () => {
    const key = await newKey();
    const { pattern, token } = await boundToken(key);
    const proof = await proofFor(key, {
      token,
      url: "https://api.example.com/docs/b",
    });
    const result = await verifyDpopRequest(request(token, proof, URL_A), {
      pattern,
      replay: new MemoryReplayStore(),
      now: () => NOW_MS,
    });
    expect(result).toEqual({ ok: false, reason: "proof_mismatch" });
  });

  it("rejects a proof older than the allowed age", async () => {
    const key = await newKey();
    const { pattern, token } = await boundToken(key);
    const proof = await proofFor(key, { token, iat: NOW_S - 120 });
    const result = await verifyDpopRequest(request(token, proof), {
      pattern,
      replay: new MemoryReplayStore(),
      now: () => NOW_MS,
      maxAgeSeconds: 60,
    });
    expect(result).toEqual({ ok: false, reason: "proof_stale" });
  });

  it("rejects a proof dated further ahead than the clock skew allows", async () => {
    const key = await newKey();
    const { pattern, token } = await boundToken(key);
    const proof = await proofFor(key, { token, iat: NOW_S + 120 });
    const result = await verifyDpopRequest(request(token, proof), {
      pattern,
      replay: new MemoryReplayStore(),
      now: () => NOW_MS,
      clockSkewSeconds: 5,
    });
    expect(result).toEqual({ ok: false, reason: "proof_stale" });
  });

  it("refuses a proof the second time it is presented", async () => {
    const key = await newKey();
    const { pattern, token } = await boundToken(key);
    const replay = new MemoryReplayStore(() => NOW_S);
    const proof = await proofFor(key, { token, jti: "same-jti" });
    const first = await verifyDpopRequest(request(token, proof), {
      pattern,
      replay,
      now: () => NOW_MS,
    });
    const second = await verifyDpopRequest(request(token, proof), {
      pattern,
      replay,
      now: () => NOW_MS,
    });
    expect(first.ok).toBe(true);
    expect(second).toEqual({ ok: false, reason: "proof_replayed" });
  });

  it("rejects a proof signed by a key other than the one the token is bound to", async () => {
    const bound = await newKey();
    const other = await newKey();
    const { pattern, token } = await boundToken(bound);
    const proof = await proofFor(other, { token });
    const result = await verifyDpopRequest(request(token, proof), {
      pattern,
      replay: new MemoryReplayStore(),
      now: () => NOW_MS,
    });
    expect(result).toEqual({ ok: false, reason: "binding_mismatch" });
  });

  it("rejects a proof whose payload was changed after signing", async () => {
    const key = await newKey();
    const { pattern, token } = await boundToken(key);
    const genuine = await proofFor(key, { token });
    const [h, , s] = genuine.split(".");
    const forged = toBase64Url(
      encoder.encode(
        JSON.stringify({
          jti: "x",
          htm: "GET",
          htu: URL_A,
          iat: NOW_S,
          ath: await hashOf(token),
        }),
      ),
    );
    const result = await verifyDpopRequest(
      request(token, `${h}.${forged}.${s}`),
      { pattern, replay: new MemoryReplayStore(), now: () => NOW_MS },
    );
    expect(result).toEqual({ ok: false, reason: "invalid_proof" });
  });

  it("rejects a proof bound to a different access token", async () => {
    const key = await newKey();
    const { pattern, token } = await boundToken(key);
    const proof = await proofFor(key, {
      token,
      ath: await hashOf("some-other-token"),
    });
    const result = await verifyDpopRequest(request(token, proof), {
      pattern,
      replay: new MemoryReplayStore(),
      now: () => NOW_MS,
    });
    expect(result).toEqual({ ok: false, reason: "ath_mismatch" });
  });

  it("reports an expired token as expired", async () => {
    const key = await newKey();
    const { pattern, token } = await boundToken(key, NOW_S - 10);
    const proof = await proofFor(key, { token });
    const result = await verifyDpopRequest(request(token, proof), {
      pattern,
      replay: new MemoryReplayStore(),
      now: () => NOW_MS,
    });
    expect(result).toEqual({ ok: false, reason: "expired" });
  });
});

describe("verifyProof", () => {
  it("returns the public key and the proof id for a good proof", async () => {
    const key = await newKey();
    const token = "opaque-token";
    const proof = await proofFor(key, { token, jti: "p-1" });
    const result = await verifyProof(proof, {
      method: "GET",
      url: URL_A,
      accessToken: token,
      nowSeconds: NOW_S,
      maxAgeSeconds: 60,
      clockSkewSeconds: 5,
    });
    expect(result).toEqual({ ok: true, jwk: key.jwk, jti: "p-1" });
  });

  it.each([
    ["wrong typ", { typ: "JWT" }],
    ["wrong alg", { alg: "HS256" }],
  ])("refuses a header with the %s", async (_name, override) => {
    const key = await newKey();
    const proof = await proofFor(key, { token: "t", ...override });
    const result = await verifyProof(proof, {
      method: "GET",
      url: URL_A,
      accessToken: "t",
      nowSeconds: NOW_S,
      maxAgeSeconds: 60,
      clockSkewSeconds: 5,
    });
    expect(result).toEqual({ ok: false, reason: "invalid_proof" });
  });

  it("refuses a key that carries its private component", async () => {
    const key = await newKey();
    const withPrivate = { ...key.jwk, d: "AAAA" };
    const proof = await proofFor(key, { token: "t", jwk: withPrivate });
    const result = await verifyProof(proof, {
      method: "GET",
      url: URL_A,
      accessToken: "t",
      nowSeconds: NOW_S,
      maxAgeSeconds: 60,
      clockSkewSeconds: 5,
    });
    expect(result).toEqual({ ok: false, reason: "invalid_proof" });
  });

  it("refuses a proof that is not three segments", async () => {
    const result = await verifyProof("only.two", {
      method: "GET",
      url: URL_A,
      accessToken: "t",
      nowSeconds: NOW_S,
      maxAgeSeconds: 60,
      clockSkewSeconds: 5,
    });
    expect(result).toEqual({ ok: false, reason: "invalid_proof" });
  });
});

describe("jwkThumbprint", () => {
  it("does not depend on the order of the members it is given", async () => {
    const key = await newKey();
    const reordered = {
      y: key.jwk.y,
      x: key.jwk.x,
      crv: key.jwk.crv,
      kty: key.jwk.kty,
    } as EcPublicJwk;
    expect(await jwkThumbprint(reordered)).toBe(await jwkThumbprint(key.jwk));
  });

  it("changes when the key changes", async () => {
    const a = await newKey();
    const b = await newKey();
    expect(await jwkThumbprint(a.jwk)).not.toBe(await jwkThumbprint(b.jwk));
  });
});
