import { describe, expect, it } from "vitest";
import { MemoryTokenStore } from "../store/memory.js";
import type {
  RequestStore,
  TokenRequest,
  TokenRequestStatus,
} from "../store/requests.js";
import { mountAdmin } from "./helpers/admin-app.js";
import { TEST_SECRET } from "./helpers/secret.js";

class CasRequestStore implements RequestStore {
  private readonly rows = new Map<string, TokenRequest>();

  put(request: TokenRequest): Promise<void> {
    this.rows.set(request.id, { ...request });
    return Promise.resolve();
  }

  get(id: string): Promise<TokenRequest | null> {
    const r = this.rows.get(id);
    return Promise.resolve(r ? { ...r } : null);
  }

  delete(id: string): Promise<void> {
    this.rows.delete(id);
    return Promise.resolve();
  }

  list(): Promise<TokenRequest[]> {
    return Promise.resolve([...this.rows.values()].map((r) => ({ ...r })));
  }

  compareAndSetStatus(
    id: string,
    from: TokenRequestStatus,
    next: TokenRequest,
  ): Promise<boolean> {
    const r = this.rows.get(id);
    if (!r || r.status !== from) return Promise.resolve(false);
    this.rows.set(id, { ...next });
    return Promise.resolve(true);
  }

  take(id: string): Promise<TokenRequest | null> {
    const r = this.rows.get(id) ?? null;
    this.rows.delete(id);
    return Promise.resolve(r ? { ...r } : null);
  }
}

const MEMBER = [
  { method: "GET" as const, path: "/admin" },
  { method: "GET" as const, path: "/admin/slides" },
];

function setup() {
  const tokens = new MemoryTokenStore();
  const requests = new CasRequestStore();
  const { call } = mountAdmin({
    store: () => tokens,
    requests: () => requests,
    member: { grants: MEMBER },
  });

  const owner = async () => {
    const res = await call("/admin/bootstrap", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Pattern-Secret": TEST_SECRET,
      },
      body: JSON.stringify({ name: "owner" }),
    });
    return ((await res.json()) as { token: string }).token;
  };
  const created = async () => {
    const res = await call("/admin/token-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Speaker",
        days: 1,
        grants: [{ method: "GET", path: "/admin/slides" }],
      }),
    });
    return (await res.json()) as { id: string; pollSecret: string };
  };
  const approve = (token: string, id: string) =>
    call(`/admin/manage/requests/${id}/approve`, {
      method: "POST",
      token,
      body: new URLSearchParams({ grants: "GET /admin/slides", days: "1" }),
    });
  const deny = (token: string, id: string) =>
    call(`/admin/manage/requests/${id}/deny`, { method: "POST", token });
  const poll = (id: string, pollSecret: string) =>
    call(`/admin/token-requests/${id}`, { token: pollSecret });
  const activeNamed = async (name: string) =>
    (await tokens.list()).filter((t) => t.name === name && !t.revokedAt);

  return { call, owner, created, approve, deny, poll, activeNamed };
}

describe("atomic request decisions", () => {
  it("lets exactly one of two concurrent approvals win, and revokes the loser's child", async () => {
    const { owner, created, approve, activeNamed } = setup();
    const token = await owner();
    const r = await created();

    const [a, b] = await Promise.all([
      approve(token, r.id),
      approve(token, r.id),
    ]);
    expect([a.status, b.status].sort()).toEqual([303, 400]);
    expect(await activeNamed("Speaker")).toHaveLength(1);
  });

  it("lets exactly one of two concurrent polls claim the approved token", async () => {
    const { owner, created, approve, poll } = setup();
    const token = await owner();
    const r = await created();
    await approve(token, r.id);

    const [p1, p2] = await Promise.all([
      poll(r.id, r.pollSecret),
      poll(r.id, r.pollSecret),
    ]);
    expect([p1.status, p2.status].sort()).toEqual([200, 404]);
  });

  it("refuses to approve a request that was already denied, and mints nothing", async () => {
    const { owner, created, approve, deny, activeNamed } = setup();
    const token = await owner();
    const r = await created();
    expect((await deny(token, r.id)).status).toBe(303);
    expect((await approve(token, r.id)).status).toBe(400);
    expect(await activeNamed("Speaker")).toHaveLength(0);
  });
});
