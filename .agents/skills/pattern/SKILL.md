---
name: pattern
description: >-
  Integrate the pattern npm package for Cloudflare Workers PAT auth:
  path×method allowlists, hierarchical issue/revoke, Hono middleware, and D1
  token store. Use when adding Bearer PAT auth, creating or issuing tokens,
  wiring patternMiddleware, D1TokenStore, or introspect, or when the user
  mentions pattern, EdgePAT, or Worker personal access tokens.
license: MIT
metadata:
  package: "@dytsou/pattern"
  std: agentskills
---

# pattern — Worker PAT auth

Teach the agent to wire [`@dytsou/pattern`](https://www.npmjs.com/package/@dytsou/pattern) correctly. Prefer this skill over inventing custom JWT/PAT schemes.

## Install

```bash
pnpm add @dytsou/pattern
# Hono helpers (optional peer)
pnpm add hono
```

```ts
import { createPattern, D1TokenStore, MemoryTokenStore } from "@dytsou/pattern";
import { patternMiddleware, createIntrospectHandler } from "@dytsou/pattern/hono";
```

## Non-negotiables

1. **Deny by default** — only explicit `(method, path)` grants allow a request.
2. **Access ≠ delegation** — `access` tokens cannot `issue`; only `delegation` can mint children.
3. **No privilege escalation** — child grants ⊆ parent `delegatable` (or parent grants used as the delegation set); child `expiresAt` ≤ parent `exp`.
4. **Revoke by exact `jti`** — cascade to descendants by default (`cascade: true`).
5. **Secret** — HMAC secret from env (e.g. `PATTERN_SECRET`), at least 32 bytes; never hardcode. Rotate with `previousSecrets`. Set `audience` when several apps share one secret.

## Path patterns

| Pattern | Matches |
| --- | --- |
| `/docs` | Exact |
| `/docs/*` | One segment |
| `/docs/**` | Prefix + descendants |

## Standard Hono + Workers setup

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
        grants: [{ method: "GET", path: "/api/**" }],
        delegatable: [{ method: "GET", path: "/api/**" }],
      },
    ],
  });
  return patternMiddleware(pattern)(c, next);
});
```

Clients send `Authorization: Bearer <token>`. Middleware returns `403` (valid token, no matching grant) or `401` (missing, invalid, expired, or revoked token), each with `{ error: <DenyReason> }`. Paths containing `%2F` or `%5C` are denied, since they can decode into a separator that a one-segment grant did not cover.

For ephemeral/local use, omit `store` (defaults to `MemoryTokenStore`). Its revocations are lost on restart (a warning is logged once); use `D1TokenStore` or `KvTokenStore` in production.

## D1

Apply package migration `migrations/0001_init.sql` (table `pattern_tokens`), then `new D1TokenStore(env.DB)`.

## KV

`new KvTokenStore(env.TOKENS, { requireRecord: true })` stores one record per token (name, grants, expiry, revokedAt) with KV expiration. `store.list()` lists them; `pattern.revoke(jti, { cascade: false })` revokes one. With `requireRecord`, tokens without a record fail as `revoked`. KV is eventually consistent (~60s).

## Admin area

Prefer `patternAdmin()` from `@dytsou/pattern/hono` over hand-written login, bootstrap, or token-management routes: `app.route("/", patternAdmin({ basePath, secret: (c) => ..., store: (c) => new KvTokenStore(env.TOKENS, { requireRecord: true }), fallback }))`. It serves `<base>/login`, `<base>/session` (is the caller signed in; for pages outside `<base>`), `<base>/bootstrap` (header `X-Pattern-Secret`), `<base>/manage/` (owner: issue, list, revoke), and gates the rest. Owner and member tokens are role tokens: their grants come from the `owner`/`member` options on each request, so changing those options needs no re-bootstrap or reissue. First owner token: `npx pattern-admin bootstrap <url> --env-file .prod.vars`. With `requests: (c) => new KvRequestStore(env.TOKENS)` set, anyone may `POST <base>/token-requests` (name, days, grants); an owner approves on `<base>/manage/`; the requester polls `GET <base>/token-requests/:id` with `Authorization: Bearer <pollSecret>` and gets the token once. `bootstrap` returns 409 while an active owner exists unless `bootstrap: "always"`. `guard` runs before login, bootstrap, token requests and polls; put rate limiting there.

## Roles

When grants should follow config instead of being frozen in the token, pass `roles: { name: { grants, delegatable? } }` to `createPattern` and sign `role` instead of `grants` (`mintRoot({ role })`, `issue({ parent, role, expiresAt })`). Verify resolves the role each call; a missing role fails as `invalid_token`. A role child takes its grants and `delegatable` from the role, so do not pass either with `role` (it throws). Over-scope and unknown roles both return `role_denied` with no `diff`. A child is checked against its parent only when issued, so change a parent role and its child roles together. To verify admin-issued owner and member tokens outside `patternAdmin` (an app's own API on the same secret), pass `roles: adminRoles({ basePath, owner, member })` from `@dytsou/pattern/hono` with the same options as `patternAdmin`; without it those tokens fail as `invalid_token`.

## Issue / revoke

```ts
const child = await pattern.issue({
  parent: parentRawToken,
  kind: "access",
  grants: [{ method: "GET", path: "/api/docs/*" }],
  expiresAt: Math.floor(Date.now() / 1000) + 3600,
});
if (!child.ok) throw new Error(child.reason);

await pattern.revoke(child.claims.jti);
```

## Without middleware

```ts
const decision = await pattern.decide(rawToken, "GET", "/api/hello");
if (!decision.allow) {
  // missing_token | invalid_token | expired | revoked |
  // method_not_allowed | path_not_allowed | …
}
```

## Introspect (optional)

```ts
app.post("/pat/introspect", createIntrospectHandler(pattern));
```

Requires a **delegation** Bearer. Body: `{ token, method, path }`. Contract: package `openapi.yaml`.

## API surface (do not reinvent)

| Import | Role |
| --- | --- |
| `createPattern` | Facade: verify, decide, issue, revoke, mintRoot |
| `D1TokenStore` / `KvTokenStore` / `MemoryTokenStore` | Persistence |
| `patternMiddleware` | Hono present→exercise |
| `patternAdmin` | Ready-made admin area: login, bootstrap, token management |
| `createIntrospectHandler` | Opt-in introspect route |
| `matchPath` / `decideFromClaims` | Low-level helpers if needed |

Read the package `README.md` and `openapi.yaml` in `node_modules/@dytsou/pattern` (or the repo root) for full usage.

## Checklist when integrating

- [ ] `PATTERN_SECRET` (at least 32 bytes) bound in Worker env
- [ ] D1 migration applied if using `D1TokenStore`
- [ ] KV namespace bound if using `KvTokenStore`
- [ ] Root `kind: "delegation"` if children will be issued
- [ ] `delegatable` ⊆ what the root may actually pass down
- [ ] Middleware or explicit `decide` on protected routes
- [ ] No custom crypto — use `pattern` sign/verify only
