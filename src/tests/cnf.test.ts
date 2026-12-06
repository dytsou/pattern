import { describe, expect, it } from "vitest";
import { createPattern } from "../pattern.js";
import { TEST_SECRET } from "./helpers/secret.js";

const GET_ALL = [{ method: "GET" as const, path: "/**" }];
const inHour = () => Math.floor(Date.now() / 1000) + 3600;

describe("cnf binding", () => {
  it("carries a root's confirmation claim through verify", async () => {
    const p = await createPattern({ secret: TEST_SECRET });
    const { token } = await p.mintRoot({
      grants: GET_ALL,
      kind: "access",
      cnf: { jkt: "thumb-a" },
    });
    const v = await p.verify(token);
    expect(v).toMatchObject({ ok: true, claims: { cnf: { jkt: "thumb-a" } } });
  });

  it("gives a child of a bound parent the same binding", async () => {
    const p = await createPattern({
      secret: TEST_SECRET,
      roots: [{ grants: GET_ALL, kind: "delegation", cnf: { jkt: "thumb-a" } }],
    });
    const child = await p.issue({
      parent: p.roots[0]!.token,
      grants: GET_ALL,
      expiresAt: inHour(),
    });
    expect(child).toMatchObject({
      ok: true,
      claims: { cnf: { jkt: "thumb-a" } },
    });
  });

  it("refuses a child that switches a parent's binding to another key", async () => {
    const p = await createPattern({
      secret: TEST_SECRET,
      roots: [{ grants: GET_ALL, kind: "delegation", cnf: { jkt: "thumb-a" } }],
    });
    const child = await p.issue({
      parent: p.roots[0]!.token,
      grants: GET_ALL,
      expiresAt: inHour(),
      cnf: { jkt: "thumb-b" },
    });
    expect(child).toMatchObject({ ok: false, reason: "invalid_cnf" });
  });

  it("accepts a child that repeats the parent's binding", async () => {
    const p = await createPattern({
      secret: TEST_SECRET,
      roots: [{ grants: GET_ALL, kind: "delegation", cnf: { jkt: "thumb-a" } }],
    });
    const child = await p.issue({
      parent: p.roots[0]!.token,
      grants: GET_ALL,
      expiresAt: inHour(),
      cnf: { jkt: "thumb-a" },
    });
    expect(child.ok).toBe(true);
  });

  it("lets an unbound parent issue a bound child, which is narrower", async () => {
    const p = await createPattern({
      secret: TEST_SECRET,
      roots: [{ grants: GET_ALL, kind: "delegation" }],
    });
    const child = await p.issue({
      parent: p.roots[0]!.token,
      grants: GET_ALL,
      expiresAt: inHour(),
      cnf: { jkt: "thumb-c" },
    });
    expect(child).toMatchObject({
      ok: true,
      claims: { cnf: { jkt: "thumb-c" } },
    });
  });
});
