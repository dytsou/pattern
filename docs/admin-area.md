# Admin area (`patternAdmin`)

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

Override with `owner: { grants, days }` and `member: { grants, days }`. Owner and member tokens are [role tokens](../README.md#roles-change-grants-without-reissuing): they carry the role name, and their grants come from these options on every request. Changing `owner.grants` or `member.grants` and redeploying applies to tokens already issued, with no re-bootstrap or reissue. Tokens issued before 1.2.0 still have grants signed in and keep them; to move an older deployment to roles, set `bootstrap: "always"`, bootstrap the new owner, then remove it. Other options: `cookieName` (default `pattern_admin`), `locale` (`"en"` or `"zh-Hant"`), `title`. Browsers without a token are sent to the login page; API clients get `401`/`403` JSON. Use a store with `requireRecord` so a token that is not registered, or was revoked, fails. Also: `audience` and `previousSecrets` (see [Secrets, rotation, and audience](../README.md#secrets-rotation-and-audience)); `bootstrap` (`"once"` by default, or `"always"`); `clientIp` (defaults to `CF-Connecting-IP`, which you should trust only behind Cloudflare); and `guard`, which runs before login, bootstrap, token requests and polls and can return a `Response` to refuse. This library does not count requests, so put rate limiting (for example a Cloudflare rate-limit rule) or a Turnstile check in `guard`.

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
