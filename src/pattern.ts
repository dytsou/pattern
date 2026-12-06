import { decideFromClaims } from "./decide.js";
import { issueChild } from "./issue.js";
import { lookupRole, resolveRole } from "./roles.js";
import {
  epochAllows,
  isEpochTokenStore,
  MemoryTokenStore,
  type TokenStore,
} from "./store/index.js";
import {
  assertSecret,
  audienceMatches,
  newJti,
  signToken,
  verifyToken,
} from "./token.js";
import type {
  Decision,
  DenyReason,
  Grant,
  HttpMethod,
  IssueRequest,
  IssueResult,
  Roles,
  TokenClaims,
  TokenKind,
} from "./types.js";

interface StaticRootBase {
  name?: string;
  kind?: TokenKind;
  /** unix seconds; default now+1y */
  exp?: number;
  maxDepth?: number;
  cnf?: { jkt: string };
}

/**
 * Either explicit `grants` (and optional `delegatable`), or a `role` whose grants and
 * delegatable come from the `roles` option on every verify. The two cannot be mixed.
 */
export type StaticRoot = StaticRootBase &
  (
    | { role?: undefined; grants: Grant[]; delegatable?: Grant[] }
    | { role: string; grants?: undefined; delegatable?: undefined }
  );

export interface CreatePatternOptions {
  secret: string;
  previousSecrets?: readonly string[];
  audience?: string;
  store?: TokenStore;
  roots?: StaticRoot[];
  /**
   * Named grant sets for role tokens. A token minted or issued with `role` is
   * resolved against this map on every verify, so editing a role here changes what
   * its existing tokens may do without reissuing them. A token whose role is
   * missing fails as `invalid_token`.
   */
  roles?: Roles;
}

export interface Pattern {
  secret: string;
  store: TokenStore;
  roots: { name?: string; token: string; claims: TokenClaims }[];
  verify(
    raw: string,
    now?: number,
  ): Promise<
    { ok: true; claims: TokenClaims } | { ok: false; reason: DenyReason }
  >;
  decide(
    rawToken: string | null,
    method: HttpMethod,
    path: string,
    now?: number,
  ): Promise<Decision>;
  issue(req: IssueRequest, now?: number): Promise<IssueResult>;
  revoke(jti: string, opts?: { cascade?: boolean }): Promise<void>;
  mintRoot(root: StaticRoot): Promise<{ token: string; claims: TokenClaims }>;
}

const ROOT_TTL_SECONDS = 60 * 60 * 24 * 365;

let warnedMemoryStore = false;

function warnMemoryStoreOnce() {
  if (warnedMemoryStore) return;
  warnedMemoryStore = true;
  console.warn(
    "[@dytsou/pattern] createPattern has no store, so revocations live in memory and are lost when the process or isolate restarts. Pass a durable store (D1TokenStore or KvTokenStore) in production.",
  );
}

export async function createPattern(
  opts: CreatePatternOptions,
): Promise<Pattern> {
  assertSecret(opts.secret);
  const previous = opts.previousSecrets ?? [];
  for (const old of previous) assertSecret(old, "previousSecrets entry");
  if (opts.audience !== undefined && opts.audience.length === 0) {
    throw new Error("audience must not be empty");
  }
  const verifyKeys: readonly string[] = [opts.secret, ...previous];
  if (!opts.store) warnMemoryStoreOnce();
  const store = opts.store ?? new MemoryTokenStore();
  const roots: Pattern["roots"] = [];

  const api: Pattern = {
    secret: opts.secret,
    store,
    roots,
    async mintRoot(root) {
      const base = {
        jti: newJti(),
        kind: root.kind ?? "delegation",
        exp: root.exp ?? Math.floor(Date.now() / 1000) + ROOT_TTL_SECONDS,
        depth: 0,
        maxDepth: root.maxDepth ?? 8,
        name: root.name,
        ...(opts.audience !== undefined ? { aud: opts.audience } : {}),
        ...(root.cnf ? { cnf: root.cnf } : {}),
      };
      let claims: TokenClaims;
      if (root.role !== undefined) {
        if (root.grants !== undefined || root.delegatable !== undefined) {
          throw new Error(
            "A role token takes its grants and delegatable from the role; do not pass grants or delegatable with role",
          );
        }
        if (!lookupRole(opts.roles, root.role)) {
          throw new Error(`Unknown role: ${root.role}`);
        }
        claims = { ...base, role: root.role, grants: [] };
      } else {
        if (!root.grants) {
          throw new Error("grants are required unless role is set");
        }
        claims = {
          ...base,
          grants: root.grants,
          delegatable: root.delegatable ?? root.grants,
        };
      }
      if (isEpochTokenStore(store)) {
        claims.epoch = store.currentEpoch();
      }
      const token = await signToken(claims, opts.secret);
      await store.put({
        jti: claims.jti,
        kind: claims.kind,
        expiresAt: claims.exp,
        name: claims.name,
        grants: claims.grants,
        delegatable: claims.delegatable,
        role: claims.role,
      });
      return { token, claims: resolveRole(claims, opts.roles) ?? claims };
    },
    async verify(raw, now = Date.now()) {
      const v = await verifyToken(raw, verifyKeys, now);
      if (!v.ok) return { ok: false, reason: v.reason };
      if (!audienceMatches(v.claims, opts.audience)) {
        return { ok: false, reason: "invalid_token" };
      }
      if (isEpochTokenStore(store)) {
        if (!epochAllows(v.claims.epoch, store.currentEpoch())) {
          return { ok: false, reason: "revoked" };
        }
      } else if (await store.isRevoked(v.claims.jti)) {
        return { ok: false, reason: "revoked" };
      }
      const claims = resolveRole(v.claims, opts.roles);
      if (!claims) return { ok: false, reason: "invalid_token" };
      return { ok: true, claims };
    },
    async decide(rawToken, method, path, now = Date.now()) {
      if (!rawToken) return { allow: false, reason: "missing_token" };
      const v = await api.verify(rawToken, now);
      if (!v.ok) return { allow: false, reason: v.reason };
      return decideFromClaims(v.claims, method, path);
    },
    async issue(req, now) {
      return issueChild(req, verifyKeys, store, now, opts.roles, opts.audience);
    },
    async revoke(jti, o) {
      await store.revoke(jti, o?.cascade ?? true);
    },
  };

  const mintedRoots = await Promise.all(
    (opts.roots ?? []).map(async (root) => {
      const minted = await api.mintRoot(root);
      return { name: root.name, token: minted.token, claims: minted.claims };
    }),
  );
  roots.push(...mintedRoots);

  return api;
}
