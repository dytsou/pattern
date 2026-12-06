# @dytsou/pattern-ratelimit

Fixed-window rate limiting for `@dytsou/pattern`, meant for the public routes of `patternAdmin` (login, bootstrap, token requests, polls). Opt in only if you need it.

## Why a separate package

The core has no counters, and a counter that is not atomic can be bypassed. Concurrent requests read the same count and both pass. This package counts with one SQL statement on D1 (`INSERT … ON CONFLICT DO UPDATE SET n = n + 1 RETURNING n`), so every request gets its own count. A `MemoryCounterStore` is included for tests and single-process use.

## Install

```bash
pnpm add @dytsou/pattern @dytsou/pattern-ratelimit
```

Apply `migrations/0001_pattern_counters.sql` with your D1 tooling.

## Use with patternAdmin

```ts
import { D1CounterStore, rateLimitGuard } from "@dytsou/pattern-ratelimit";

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

A request over the limit gets `429` with `Retry-After` and `{ "error": "rate_limited" }`. Actions without a rule are not limited.

## Notes

- The default client key is `CF-Connecting-IP`. Anyone can send that header, so trust it only behind Cloudflare. Without it, every request shares the key `unknown`. Pass `key` to use something else.
- Counters are fixed windows, so a client can send up to twice the limit across a window boundary.
- Call `purgeExpired(now)` on `D1CounterStore` from a scheduled job to delete old counters.
- Every increment is a D1 write. Put the limits where a flood would hurt, not on every route.
