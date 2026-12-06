import { Hono } from "hono";
import {
  type PatternAdminOptions,
  patternAdmin,
} from "../../hono/admin/index.js";
import { KvRequestStore, KvTokenStore } from "../../store/index.js";
import { FakeKv } from "./fake-kv.js";
import { TEST_SECRET } from "./secret.js";

export const ORIGIN = "http://localhost";

export type AdminAppOptions = Partial<PatternAdminOptions> & { kv?: FakeKv };

export function mountAdmin(options: AdminAppOptions = {}): {
  app: Hono;
  kv: FakeKv;
  call: (
    path: string,
    init?: RequestInit & { token?: string },
  ) => Response | Promise<Response>;
} {
  const { kv: givenKv, ...rest } = options;
  const kv = givenKv ?? new FakeKv();
  const app = new Hono();
  app.route(
    "/",
    patternAdmin({
      basePath: "/admin",
      secret: () => TEST_SECRET,
      store: () => new KvTokenStore(kv, { requireRecord: true }),
      requests: () => new KvRequestStore(kv),
      fallback: (c) => c.text("ok"),
      ...rest,
    }),
  );
  const call = (path: string, init: RequestInit & { token?: string } = {}) => {
    const headers = new Headers(init.headers);
    if (init.token) headers.set("Authorization", `Bearer ${init.token}`);
    return app.request(`${ORIGIN}${path}`, { ...init, headers });
  };
  return { app, kv, call };
}
