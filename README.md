# pattern

> Upgrading from 1.x? See [docs/upgrading-2.0.md](docs/upgrading-2.0.md) for the breaking changes.

Personal Access Token Through Edge-based Rules and Nested Delegation: A Personal Access Token (PAT) auth for Cloudflare Workers: **path × method** allowlists, hierarchical issuance, and exact `jti` revocation.

## Install

```bash
pnpm add @dytsou/pattern
pnpm add hono
```

Imports:

```ts
import { createPattern, D1TokenStore, KvTokenStore, MemoryTokenStore } from "@dytsou/pattern";
import { patternMiddleware, createIntrospectHandler, patternAdmin } from "@dytsou/pattern/hono";
```

## Quick start (Hono on Workers)

```ts
import { Hono } from "hono";
import { createPattern, D1TokenStore } from "@dytsou/pattern";
import { patternMiddleware } from "@dytsou/pattern/hono";

type Env = { PATTERN_SECRET: string; DB: D1Database };

const app = new Hono<{ Bindings: Env }>();

app.use("*", async (c, next) => {
  const pattern = await createPattern({
    secret: c.env.PATTERN_SECRET,
    store: new D1TokenStore(c.env.DB),
    roots: [
      {
        name: "root",
        kind: "delegation",
        grants: [
          { method: "GET", path: "/docs/**" },
          { method: "GET", path: "/api/**" },
        ],
        // what this token may pass to children
        delegatable: [{ method: "GET", path: "/docs/**" }],
      },
    ],
  });

  // Log once at boot if you need the minted root token:
  // console.log(pattern.roots[0]?.token);

  return patternMiddleware(pattern)(c, next);
});

app.get("/docs/hello", (c) => c.text("hello"));

export default app;
```

Call your API with:

```http
Authorization: Bearer <token>
```

Without a matching grant, the middleware responds `403`. A missing, invalid, expired, or revoked token gets `401`. Either way the body is `{ "error": "<reason>" }`. A path containing an encoded slash (`%2F`) or backslash (`%5C`) is denied as `path_not_allowed`, because a route may decode it into a separator that the grant did not cover.

## Concepts

| Idea | Meaning |
| --- | --- |
| **Grant** | One allowed `(method, path-pattern)` pair |
| **Access token** | Can call APIs that match `grants`; cannot issue children |
| **Delegation token** | Can call APIs and issue narrower children via `delegatable` |
| **Attenuation** | Children cannot gain methods/paths or a longer expiry than the parent |
| **Revoke** | Exact `jti`; cascade revokes descendants by default |

Path patterns:

| Pattern | Matches |
| --- | --- |
| `/docs` | Exact path |
| `/docs/*` | One segment (`/docs/a`, not `/docs/a/b`) |
| `/docs/**` | Prefix and all descendants |

## Create a Pattern instance

```ts
const pattern = await createPattern({
  secret: env.PATTERN_SECRET, // at least 32 bytes: openssl rand -base64 32
  store: new MemoryTokenStore(), // default if omitted
  roots: [
    /* optional StaticRoot[] minted at create time */
  ],
});
```

`pattern` exposes:

| Method | Use |
| --- | --- |
| `verify(raw)` | Validate signature, expiry, revocation |
| `decide(raw, method, path)` | Verify + allowlist check |
| `issue({ parent, grants, expiresAt, ... })` | Mint a child under a parent token |
| `revoke(jti, { cascade? })` | Revoke (cascade defaults to `true`) |
| `mintRoot(root)` | Mint another root after create |
| `roots` | Roots minted from `createPattern({ roots })` |

## Issue a child token

Only a **delegation** parent can issue. Child grants must be covered by the parent's `delegatable` (or `grants` when used as the delegation set), and `expiresAt` must be ≤ parent `exp`.

```ts
const child = await pattern.issue({
  parent: rootToken, // raw Bearer token string
  kind: "access", // or "delegation"
  grants: [{ method: "GET", path: "/docs/*" }],
  expiresAt: Math.floor(Date.now() / 1000) + 3600,
});

if (!child.ok) {
  // child.reason, optional child.diff (excessGrants, expiryTooLong, …)
  throw new Error(child.reason);
}

// child.token → give to the client
// child.claims.jti → keep if you need to revoke later
```

## Roles: change grants without reissuing

Grants signed into a token are fixed until it expires. When what a group of tokens may do should follow your config, sign a role name instead and define the role on the instance:

```ts
const pattern = await createPattern({
  secret: env.PATTERN_SECRET,
  store,
  roles: {
    lead: { grants: [{ method: "GET", path: "/talks/**" }], delegatable: [{ method: "GET", path: "/talks/*" }] },
    speaker: { grants: [{ method: "GET", path: "/talks/slides" }] },
  },
});

const lead = await pattern.mintRoot({ role: "lead", maxDepth: 2 });
const speaker = await pattern.issue({ parent: lead.token, role: "speaker", expiresAt });
```

`verify` and `decide` look the role up on every call, so editing `roles` and redeploying changes what existing tokens may do. A role token carries `grants: []`. A verifier whose `roles` lacks that role, or has a malformed entry, rejects the token as `invalid_token`.

A role child takes its grants and `delegatable` from the role, so passing either together with `role` throws. A role child is checked against its parent when it is issued, not again later. Editing roles can therefore leave an existing child wider than its parent: change a parent role and its child roles together, then check the children. An over-scope role and an unknown role both return `role_denied`, with no `diff`, so a caller cannot read a role's contents or list role names. Expiry and depth failures of a role child also read as `role_denied`. Revocation works as before.

Owner and member tokens from [`patternAdmin`](docs/admin-area.md) are role tokens too. To verify them outside `patternAdmin`, such as in an app's own API on the same secret and store, pass `roles: adminRoles({ basePath, owner, member })` from `@dytsou/pattern/hono`, with the same `owner` and `member` options. Without it they fail as `invalid_token`.

## Revoke

```ts
await pattern.revoke(child.claims.jti);
// await pattern.revoke(jti, { cascade: false }); // this jti only
```

Later requests with that token fail with `revoked`.

Exact `jti` mesh (`MemoryTokenStore` / `D1TokenStore` / `KvTokenStore`) is the default. For ultra-minimal deploys, `EpochTokenStore` stamps `claims.epoch` and treats any `revoke` as a **global generation bump** (all prior tokens die). Persist `store.state` yourself if you need durability across isolates.

```ts
import { createPattern, EpochTokenStore } from "@dytsou/pattern";

const store = new EpochTokenStore(); // or new EpochTokenStore({ epoch: n }) from KV
const pattern = await createPattern({ secret, store, roots: [/* … */] });
await pattern.revoke("any-jti"); // bumps epoch — cascade is irrelevant
```

`MemoryTokenStore` also exposes `stats()` / `list()` for light operator visibility (counts and in-memory rows — not an admin product).

## Persist with D1

1. Apply [`migrations/0001_init.sql`](migrations/0001_init.sql) to your D1 database.
2. Pass `D1TokenStore`:

```ts
import { createPattern, D1TokenStore } from "@dytsou/pattern";

const pattern = await createPattern({
  secret: env.PATTERN_SECRET,
  store: new D1TokenStore(env.DB),
  roots: [
    /* ... */
  ],
});
```

For local tests or ephemeral Workers, omit `store` (uses `MemoryTokenStore`). Its revocations are lost when the process or isolate restarts, so the first such instance logs a warning. Use `D1TokenStore` or `KvTokenStore` in production.

## Persist with Workers KV

`KvTokenStore` keeps one record per token in a KV namespace, with its `name`, `grants`, `kind`, expiry, and revocation time. Entries expire with the token.

```ts
import { createPattern, KvTokenStore } from "@dytsou/pattern";

type Env = { PATTERN_SECRET: string; TOKENS: KVNamespace };

const store = new KvTokenStore(env.TOKENS, { requireRecord: true });
const pattern = await createPattern({ secret: env.PATTERN_SECRET, store });

await store.list(); // every token: name, grants, kind, expiresAt, revokedAt
await pattern.revoke(jti, { cascade: false }); // this token only
```

| Option | Default | Effect |
| --- | --- | --- |
| `prefix` | `"pattern:"` | Key prefix, so several apps can share one namespace |
| `requireRecord` | `false` | A token with no record fails as `revoked`. The namespace becomes an allowlist: only tokens minted through this store pass, so each one can be listed and revoked on its own |

KV is eventually consistent. A revoke, and with `requireRecord` a freshly minted token, can take about a minute to reach every location. Use D1 when that window matters.

Revoking an unknown `jti` writes a tombstone with no expiry, so revoking a token minted elsewhere with the same secret still works.

### Secrets, rotation, and audience

`secret` must be at least 32 bytes of UTF-8, or `createPattern` throws. Generate one with `openssl rand -base64 32`.

To rotate, deploy with the new value as `secret` and the old one in `previousSecrets`. New tokens are signed with `secret`, and both keys verify. Remove the old one when the tokens signed with it should stop working.

```ts
const pattern = await createPattern({
  secret: env.PATTERN_SECRET,
  previousSecrets: [env.PATTERN_SECRET_OLD],
  store,
});
```

`audience` stamps `aud` on every token the instance mints, and children inherit it. An instance created with an `audience` rejects tokens whose `aud` differs, so a token minted for one app does not work in another app that shares the secret. Root tokens last one year by default.

## Admin area (`patternAdmin`)

`patternAdmin()` mounts a ready-made admin area on a Hono app: token login with an HttpOnly cookie, owner bootstrap, a management page that issues, lists and revokes member tokens, and an auth gate for everything else under `basePath`.

The full reference (routes, roles, options, token requests, CSRF) is in [docs/admin-area.md](docs/admin-area.md).

## Without middleware

Pass the raw token string (the part after `Bearer `):

```ts
const decision = await pattern.decide(rawToken, "GET", "/docs/hello");

if (!decision.allow) {
  // decision.reason: missing_token | invalid_token | expired | revoked |
  //                   method_not_allowed | path_not_allowed | …
}
```

## Optional introspect endpoint

Mount only behind your own auth expectations (handler requires a **delegation** Bearer):

```ts
import { createIntrospectHandler } from "@dytsou/pattern/hono";

app.post("/pat/introspect", createIntrospectHandler(pattern));
```

Request body: `{ "token", "method", "path" }`. See [`openapi.yaml`](openapi.yaml) for the HTTP shape.

## Sender-constrained tokens (DPoP)

A token can be bound to a client key with the `cnf.jkt` claim, the RFC 7638 thumbprint of the client's public key. `verifyDpopRequest` then checks the `DPoP` proof (RFC 9449): method, URL, freshness, the hash of the access token, the key binding, and replay.

```ts
import { jwkThumbprint, verifyDpopRequest } from "@dytsou/pattern";
import { D1ReplayStore } from "@dytsou/pattern/d1";

const { token } = await pattern.mintRoot({
  grants,
  kind: "access",
  cnf: { jkt: await jwkThumbprint(clientPublicJwk) },
});

const result = await verifyDpopRequest(request, {
  pattern,
  replay: new D1ReplayStore(env.DB),
});
if (!result.ok) return new Response(result.reason, { status: 401 });
```

- Clients send `Authorization: DPoP <token>` and a `DPoP` proof header. A Bearer token is refused.
- A child of a bound token keeps the same binding. Issuing one with another key fails as `invalid_cnf`.
- Replay needs an atomic store. Use `D1ReplayStore` from `@dytsou/pattern/d1` (migration `migrations/0004_pattern_dpop_jti.sql`). `MemoryReplayStore` is for tests and single-process use.

## Property corpus

Shipped invariants (peer `fast-check`):

```ts
import { runPropertyCorpus } from "@dytsou/pattern/properties";

await runPropertyCorpus(); // or call propDenyByDefault, propRevokePropagates, …
```

## Rate limiting

`rateLimitGuard` plugs into `patternAdmin`'s `guard` hook. A client over its limit gets `429` with `Retry-After`. Counts are fixed windows. The default store is in memory. Use `D1CounterStore` from `@dytsou/pattern/d1` to count across isolates.

```ts
import { rateLimitGuard } from "@dytsou/pattern";
import { D1CounterStore } from "@dytsou/pattern/d1";

patternAdmin<Env>({
  basePath: "/admin",
  secret: (c) => c.env.PATTERN_SECRET,
  store: (c) => new KvTokenStore(c.env.TOKENS, { requireRecord: true }),
  guard: rateLimitGuard<Env>({
    store: (c) => new D1CounterStore(c.env.DB),
    limits: {
      login: { limit: 10, windowSeconds: 60 },
      "token-request": { limit: 5, windowSeconds: 3600 },
    },
  }),
});
```

- The default client key is `CF-Connecting-IP`, which you should trust only behind Cloudflare. Pass `key` to use something else.
- A fixed window can admit up to twice the limit across a boundary.

## Cloudflare D1 (`@dytsou/pattern/d1`)

The D1 adapters sit under their own subpath, so the main entry never imports them. Apply the migrations `migrations/0002_pattern_requests.sql`, `0003_pattern_counters.sql`, and `0004_pattern_dpop_jti.sql` with `wrangler d1 migrations apply`.

- `D1RequestStore`: token requests with atomic approvals and claims (compare-and-set, `DELETE … RETURNING`). Pass it as `requests:` to `patternAdmin`.
- `D1CounterStore`: rate-limit counters, incremented in one statement.
- `D1ReplayStore`: DPoP proof replay detection.

Each store has `purgeExpired(now)` for a scheduled job. Not covered: `bootstrap: "once"` still checks, then inserts, so two concurrent bootstraps can both mint an owner.

### KV alternatives (not atomic)

If you cannot use D1, these run on Workers KV, from the main entry:

- `KvRequestStore`: the token request store on KV (already available). It has no compare-and-set, so two owners can still approve the same request.
- `KvCounterStore`: rate-limit counters. Concurrent requests can read the same count, so limits are approximate. KV expires counters on its own.
- `KvReplayStore`: DPoP replay. Two first uses that race can both pass.

Use these only when approximate limits and rare duplicate replays are acceptable. Otherwise use the D1 stores.

## Examples

| Path | Runtime |
| --- | --- |
| [`examples/hono-worker`](examples/hono-worker) | Cloudflare Workers + Hono + D1 |
| [`examples/runtimes/smoke.ts`](examples/runtimes/smoke.ts) | Node 20+ / Bun / Deno (Web Crypto) |

Traditional Chinese overview: [`README.zh-TW.md`](README.zh-TW.md) (English remains canonical).

## AI agents (Cursor, Claude Code, Codex, OpenCode, Kimi, …)

This repo ships an [Agent Skill](https://agentskills.io) so coding agents can wire `pattern` correctly:

| Layout | Agents |
| --- | --- |
| [`.agents/skills/pattern/`](.agents/skills/pattern/SKILL.md) | Cursor, Codex, OpenCode, Kimi, AGI, other agentskills clients |
| `.claude/skills/pattern/` | Claude Code (symlink) |
| `.cursor/skills/`, `.codex/skills/`, `.opencode/skills/` | Extra discovery paths (symlinks) |

Project pointer: [`AGENTS.md`](AGENTS.md). The published package includes `.agents/` + `AGENTS.md` — copy `node_modules/@dytsou/pattern/.agents/skills/pattern` into your app’s `.agents/skills/pattern` if you consume via npm.

## License

See [LICENSE](LICENSE) for details.