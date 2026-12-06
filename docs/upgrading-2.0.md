# Upgrading to 2.0

2.0 is a major release. The changes below can break existing code or deployments. Each one says what to change.

## Breaking changes

### Secrets must be at least 32 bytes

`createPattern` throws for a shorter secret. With `patternAdmin` the first request then fails. Generate a secret with `openssl rand -base64 32`. To rotate without downtime, put the new value in `secret` and the old one in `previousSecrets`.

### `bootstrap` is `"once"` by default

A second owner's `POST /bootstrap` returns `409 already_bootstrapped` while an active owner exists. To add another owner, either revoke the existing one first, or deploy with `bootstrap: "always"`, bootstrap, then remove it. Revoking an owner also revokes every token it issued.

### Valid tokens denied by grants get 403

`patternMiddleware` answers `403` when a valid token's grants do not cover the request (`path_not_allowed`, `method_not_allowed`, `not_delegatable`). It still answers `401` for missing, invalid, expired, or revoked tokens. Before 2.0 it answered `401` for both. Update clients that branch on 401.

### Encoded slashes and backslashes are denied

A path containing `%2F` or `%5C` is denied as `path_not_allowed`. A one-segment grant such as `/admin/*` used to allow `/admin/secret%2Fx`, which reached the handler as `secret/x`. If your IDs contain encoded slashes, change the IDs or the grants.

### Default lifetimes are shorter

- Owner tokens: 365 days becomes 90. Set `owner: { days }` to keep a longer lifetime.
- Root tokens from `mintRoot` and `roots`: ten years becomes one year. Pass `exp` to keep a longer lifetime.

### Cross-site POSTs with the login cookie get 403

An unsafe request (POST, PUT, PATCH, DELETE) that carries the admin login cookie is refused with `403 {"error":"cross_origin"}` when its `Origin` is not the app's own, or when it carries `Sec-Fetch-Site: cross-site`. Bearer-authenticated requests, bootstrap, and anonymous token requests are exempt. Behind a proxy that rewrites the host, make sure the origin the browser sends matches the one the app sees.

### Child tokens cannot raise the depth limit

A child's `maxDepth` is clamped to its parent's. Before 2.0 a child could set a higher limit. Set `maxDepth` on the root to the value you need.

### Invalid issue input is refused

`issue` returns `invalid_expiry` for a non-finite `expiresAt`, and `invalid_max_depth` for a negative or fractional `maxDepth`. Before 2.0 a non-finite expiry produced a token that never verified.

### Approvals made before the upgrade must be requested again

Approved tokens are now sealed in the request store. An approval that was waiting to be claimed at upgrade time cannot be opened. The requester gets `404` on poll and must request again.

## Additions (not breaking)

- Sender-constrained tokens (DPoP, RFC 9449) in the main entry: `verifyDpopRequest`, `verifyProof`, `jwkThumbprint`, `MemoryReplayStore`. Tokens may carry an optional `cnf.jkt` claim.
- Rate limiting in the main entry: `createRateLimiter`, `rateLimitGuard`, `MemoryCounterStore`. Plug the guard into `patternAdmin`.
- Cloudflare D1 adapters at `@dytsou/pattern/d1`: `D1RequestStore`, `D1CounterStore`, `D1ReplayStore`. Apply the migrations in `migrations/` (`0002` to `0004`).
- KV alternatives, not atomic: `KvCounterStore`, `KvReplayStore`. `KvRequestStore` was already available.
- `patternAdmin` options: `audience`, `previousSecrets`, `bootstrap`, `clientIp`, `guard`.
- Optional `RequestStore` methods `compareAndSetStatus` and `take`. `D1RequestStore` implements them.
