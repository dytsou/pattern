# @dytsou/pattern-atomic-d1

A D1-backed token request store for `@dytsou/pattern`. Opt in only if you run `patternAdmin` with token requests on D1.

## Why

With the KV request store, two owners can approve the same request, and two polls can claim the same approved token. Both races come from read-then-write. This store makes each decision and each claim one SQL statement:

- `compareAndSetStatus` is `UPDATE … WHERE id = ? AND status = 'pending'`. Exactly one of two concurrent approvals wins. The loser's child token is revoked before anyone can claim it.
- `take` is `DELETE … RETURNING`. Exactly one poll gets the approved token.

## Install

```bash
pnpm add @dytsou/pattern @dytsou/pattern-atomic-d1
```

Apply the migration in `migrations/0001_pattern_requests.sql` with your D1 tooling, for example `wrangler d1 migrations apply`.

## Use

```ts
import { D1RequestStore } from "@dytsou/pattern-atomic-d1";

patternAdmin<Env>({
  basePath: "/admin",
  secret: (c) => c.env.PATTERN_SECRET,
  store: (c) => new KvTokenStore(c.env.TOKENS, { requireRecord: true }),
  requests: (c) => new D1RequestStore(c.env.DB),
});
```

The core ignores a request after its `expiresAt`, but the row stays until you delete it. Call `purgeExpired(now)` from a scheduled job.

## Not covered

- **Bootstrap with `bootstrap: "once"`** still checks for an active owner, then inserts. Two concurrent bootstraps can both mint an owner. Closing that needs an atomic token store, which this package does not provide.
- The loser's child token exists for a few milliseconds before it is revoked. It is never returned to anyone.
