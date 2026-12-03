# pattern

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

Without a matching grant (or with a missing/invalid/revoked token), the middleware responds `401` and `{ "error": "<reason>" }`.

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
  secret: env.PATTERN_SECRET, // long random string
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

A role child takes its grants and `delegatable` from the role, so passing either together with `role` throws. A role child is checked against its parent when it is issued, not again later. Editing roles can therefore leave an existing child wider than its parent: change a parent role and its child roles together, then check the children. An over-scope role and an unknown role both return `role_denied`, with no `diff`, so a caller cannot read a role's contents or list role names. Revocation, expiry and depth work as before.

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

For local tests or ephemeral Workers, omit `store` (uses `MemoryTokenStore`).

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

## Admin area (`patternAdmin`)

`patternAdmin()` mounts a ready-made admin area on a Hono app: token login with an HttpOnly cookie, owner bootstrap, a management page that issues, lists and revokes member tokens, and an auth gate for everything else under `basePath`.

```ts
import { Hono } from "hono";
import { KvTokenStore } from "@dytsou/pattern";
import { patternAdmin } from "@dytsou/pattern/hono";

type Env = { Bindings: { PATTERN_SECRET: string; TOKENS: KVNamespace; ASSETS: Fetcher } };

const app = new Hono<Env>();
app.route(
  "/",
  patternAdmin<Env>({
    basePath: "/admin",
    secret: (c) => c.env.PATTERN_SECRET,
    store: (c) => new KvTokenStore(c.env.TOKENS, { requireRecord: true }),
    fallback: (c) => c.env.ASSETS.fetch(c.req.raw), // your admin pages, once authorized
  }),
);
export default app;
```

| Route (under `basePath`) | Who | Does |
| --- | --- | --- |
| `GET /login`, `POST /login`, `POST /logout` | anyone | Paste a token; it becomes an HttpOnly, `SameSite=Strict` cookie scoped to `basePath` |
| `GET /session` | anyone | `200 { authenticated: true, name, kind, expiresAt, canManage }` when the caller's token opens `basePath`, else `401 { authenticated: false, reason }`. Lets pages outside `basePath`, which cannot read the HttpOnly cookie, show admin links: a same-origin `fetch()` still sends the cookie |
| `POST /bootstrap` | holder of the secret (`X-Pattern-Secret` header) | Mints an owner token into the store |
| `GET /manage/`, `POST /manage/`, `POST /manage/revoke` | owner | Management page: issue, list, revoke. Server-rendered with Hono JSX and plain form posts, no client script |
| `GET /manage/tokens`, `POST /manage/tokens`, `POST /manage/tokens/:jti/revoke` | owner | JSON API behind the page |
| anything else | per grants | Handed to `fallback`; `404` without one |

| Role | Default grants | Default lifetime |
| --- | --- | --- |
| Owner (`delegation`, minted by bootstrap) | `GET` and `POST` on `<base>/**` | 365 days |
| Member (`access`, issued on the page) | `GET <base>` | 30 days, capped at the owner's expiry |

Override with `owner: { grants, days }` and `member: { grants, days }`. Owner and member tokens are [role tokens](#roles-change-grants-without-reissuing): they carry the role name, and their grants come from these options on every request. Changing `owner.grants` or `member.grants` and redeploying applies to tokens already issued, with no re-bootstrap or reissue. Tokens issued before 1.2.0 still have grants signed in and keep them; bootstrap a new owner once to move to roles. Other options: `cookieName` (default `pattern_admin`), `locale` (`"en"` or `"zh-Hant"`), `title`. Browsers without a token are sent to the login page; API clients get `401`/`403` JSON. Use a store with `requireRecord` so a token that is not registered, or was revoked, fails.

Create the first owner token with the bundled CLI:

```bash
PATTERN_SECRET=... npx pattern-admin bootstrap https://example.com
npx pattern-admin bootstrap https://example.com --env-file .prod.vars --days 90 --name alice --base /admin
```

The token goes to stdout, its `jti` and expiry to stderr.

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

## Property corpus

Shipped invariants (peer `fast-check`):

```ts
import { runPropertyCorpus } from "@dytsou/pattern/properties";

await runPropertyCorpus(); // or call propDenyByDefault, propRevokePropagates, …
```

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