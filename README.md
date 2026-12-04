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

Owner and member tokens from [`patternAdmin`](#admin-area-patternadmin) are role tokens too. To verify them outside `patternAdmin`, such as in an app's own API on the same secret and store, pass `roles: adminRoles({ basePath, owner, member })` from `@dytsou/pattern/hono`, with the same `owner` and `member` options. Without it they fail as `invalid_token`.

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
| `POST /bootstrap` | holder of the secret (`X-Pattern-Secret` header) | Mints an owner token into the store. Returns `409 already_bootstrapped` while an active owner exists, unless `bootstrap: "always"` |
| `GET /manage/`, `POST /manage/`, `POST /manage/revoke` | owner | Management page: issue, list, revoke. Server-rendered with Hono JSX and plain form posts, no client script |
| `GET /manage/tokens`, `POST /manage/tokens`, `POST /manage/tokens/:jti/revoke` | owner | JSON API behind the page |
| anything else | per grants | Handed to `fallback`; `404` without one |

| Role | Default grants | Default lifetime |
| --- | --- | --- |
| Owner (`delegation`, minted by bootstrap) | `GET` and `POST` on `<base>/**` | 90 days |
| Member (`access`, issued on the page) | `GET <base>` | 30 days, capped at the owner's expiry |

Override with `owner: { grants, days }` and `member: { grants, days }`. Owner and member tokens are [role tokens](#roles-change-grants-without-reissuing): they carry the role name, and their grants come from these options on every request. Changing `owner.grants` or `member.grants` and redeploying applies to tokens already issued, with no re-bootstrap or reissue. Tokens issued before 1.2.0 still have grants signed in and keep them; to move an older deployment to roles, set `bootstrap: "always"`, bootstrap the new owner, then remove it. Other options: `cookieName` (default `pattern_admin`), `locale` (`"en"` or `"zh-Hant"`), `title`. Browsers without a token are sent to the login page; API clients get `401`/`403` JSON. Use a store with `requireRecord` so a token that is not registered, or was revoked, fails. Also: `audience` and `previousSecrets` (see [Secrets, rotation, and audience](#secrets-rotation-and-audience)); `bootstrap` (`"once"` by default, or `"always"`); `clientIp` (defaults to `CF-Connecting-IP`, which you should trust only behind Cloudflare); and `guard`, which runs before login, bootstrap, token requests and polls and can return a `Response` to refuse. This library does not count requests, so put rate limiting (for example a Cloudflare rate-limit rule) or a Turnstile check in `guard`.

**CSRF.** A POST that carries the login cookie and an `Origin` other than the app's own gets `403 {"error":"cross_origin"}`, and so does one with no `Origin` that the browser marks `Sec-Fetch-Site: cross-site`. Bearer-authenticated requests, bootstrap, and anonymous token requests are exempt. Behind a proxy that rewrites the host, the origin the app sees must match the one the browser sends.

Create the first owner token with the bundled CLI:

```bash
PATTERN_SECRET=... npx pattern-admin bootstrap https://example.com
npx pattern-admin bootstrap https://example.com --env-file .prod.vars --days 90 --name alice --base /admin
```

The token goes to stdout, its `jti` and expiry to stderr.

### Token requests

Owners can still issue member tokens directly on the management page. With `requests` set, a requester can also ask for a token, and the token reaches the requester without copy and paste:

```ts
patternAdmin<Env>({
  basePath: "/admin",
  secret: (c) => c.env.PATTERN_SECRET,
  store: (c) => new KvTokenStore(c.env.TOKENS, { requireRecord: true }),
  requests: (c) => new KvRequestStore(c.env.TOKENS),
});
```

1. The requester asks. No token is needed. `grants` is optional and defaults to the member grants; it cannot exceed them.

   ```bash
   curl -X POST https://example.com/admin/token-requests \
     -H 'Content-Type: application/json' \
     -d '{"name":"Assistant A","days":7,"grants":[{"method":"GET","path":"/admin/slides"}]}'
   # 201 {"id":"…","pollSecret":"…","expiresAt":…,"status":"pending"}
   ```

2. An owner approves or denies it on the management page. Approval may change the grants and the days, but the grants must stay within the member grants.
3. The requester polls with the `pollSecret` until the request is decided:

   ```bash
   curl https://example.com/admin/token-requests/<id> -H "Authorization: Bearer <pollSecret>"
   # {"status":"pending"} | {"status":"denied"} | {"status":"approved","token":"pat….","jti":"…","expiresAt":…}
   ```

The token is returned once, and a later poll gets `404`, as does a wrong secret or an expired request. Requests wait 30 minutes for a decision, and an approved token must be claimed within 10 minutes.

- **The approved token is a child of the approving owner.** It cannot outlive that owner, and revoking the owner revokes it. It has fixed grants, so it does not follow the `member` config. It needs no admin roles to verify, since its grants are signed in.
- **It is sealed in KV until claimed.** The approved token is encrypted with AES-GCM under a key derived from `secret` and bound to the request id, so reading the store alone yields no usable token. Approvals made before this version have to be requested again.
- **An unclaimed token stays in the token list** until it expires. Revoke it there if the requester never came back.
- **At most 50 requests wait at once, and 5 per requester** when the requester's address is known (`clientIp`). Past a requester's cap, that requester's own oldest request is evicted; past the global cap, the oldest pending request anywhere is. Owners see the address and User-Agent on the page. Guard `POST /token-requests` with `guard` (rate limit or Turnstile): the per-requester cap alone does not stop a flood from many addresses.
- **Deciding is last-write-wins.** KV has no compare-and-set, so two owners deciding the same request at once can both succeed.
- **Two polls that arrive together** can both get the same token. They never get two different ones.
- `KvRequestStore` needs a KV namespace with `delete`, such as a Workers `KVNamespace`.

Without `requests`, the request routes and the section do not exist.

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