import type { Context, Env, Hono } from "hono";
import type { RequestStore } from "../../../store/requests.js";
import { bearer } from "../../middleware.js";
import { noStore, readJson } from "../http.js";
import type { AdminConfig } from "../options.js";
import type { AdminService, RequestInput } from "../service.js";

const STATUS: Record<string, 400 | 429> = {
  name_required: 400,
  name_too_long: 400,
  invalid_grants: 400,
  exceeds_member_grants: 400,
  too_many_requests: 429,
};

/**
 * Public token requests. Registered before the gate, so no token is needed: a request
 * creates a pending entry, and its poll secret (returned once) is the only way to read it.
 */
export function requestRoutes<E extends Env>(
  app: Hono<E>,
  config: AdminConfig<E>,
  service: AdminService<E>,
  requestsFor: (c: Context<E>) => RequestStore,
) {
  const { base } = config;

  app.post(`${base}/token-requests`, async (c) => {
    const refused = await config.guard?.(c, "token-request");
    if (refused) return refused;
    const body = await readJson<RequestInput>(c);
    const result = await service.createRequest(requestsFor(c), body, {
      clientIp: config.clientIp(c),
      userAgent: c.req.header("User-Agent"),
    });
    if (!result.ok) {
      return noStore(
        c.json({ error: result.error }, STATUS[result.error] ?? 400),
      );
    }
    return noStore(
      c.json(
        {
          id: result.id,
          pollSecret: result.pollSecret,
          expiresAt: result.expiresAt,
          status: "pending",
        },
        201,
      ),
    );
  });

  app.get(`${base}/token-requests/:id`, async (c) => {
    const refused = await config.guard?.(c, "token-poll");
    if (refused) return refused;
    const s = await service.session(c);
    const claimed = await service.pollRequest(
      s,
      requestsFor(c),
      c.req.param("id"),
      bearer(c.req.header("Authorization")) ?? "",
    );
    if (!claimed) return noStore(c.json({ error: "not_found" }, 404));
    return noStore(c.json(claimed));
  });
}
