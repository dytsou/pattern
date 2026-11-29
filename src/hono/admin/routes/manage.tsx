import type { Context, Env, Hono } from "hono";
import { noStore, readForm, readJson } from "../http.js";
import type { AdminConfig } from "../options.js";
import type { AdminService, Session } from "../service.js";
import type { ManageNotice } from "../views/issue-notice.js";
import { ManagePage } from "../views/manage-page.js";

/** Owner routes: the management page (form posts) and the same operations as JSON. */
export function manageRoutes<E extends Env>(
  app: Hono<E>,
  config: AdminConfig<E>,
  service: AdminService<E>,
) {
  const { base, m } = config;

  const render = async (
    c: Context<E>,
    s: Session,
    notice?: ManageNotice,
    status: 200 | 400 = 200,
  ) =>
    noStore(
      await c.html(
        <ManagePage
          m={m}
          base={base}
          defaultDays={config.member.days}
          tokens={await service.listTokens(s)}
          self={s.claims?.jti}
          notice={notice}
        />,
        status,
      ),
    );

  app.get(`${base}/manage`, (c) => c.redirect(`${base}/manage/`, 308));
  app.get(`${base}/manage/`, async (c) => render(c, await service.session(c)));

  app.post(`${base}/manage/`, async (c) => {
    const s = await service.session(c);
    const form = await readForm(c);
    const issued = await service.issueMember(s, form.name, Number(form.days));
    if (!issued.ok) {
      const message =
        issued.error === "name_required" ? m.nameRequired : issued.error;
      return render(c, s, { kind: "error", message }, 400);
    }
    return render(c, s, {
      kind: "issued",
      token: issued.token,
      name: form.name?.trim() ?? "",
    });
  });

  app.post(`${base}/manage/revoke`, async (c) => {
    const s = await service.session(c);
    await service.revokeToken(s, (await readForm(c)).jti ?? "");
    return c.redirect(`${base}/manage/`, 303);
  });

  app.get(`${base}/manage/tokens`, async (c) => {
    const s = await service.session(c);
    const tokens = await service.listTokens(s);
    return noStore(c.json({ self: s.claims?.jti, tokens }));
  });

  app.post(`${base}/manage/tokens`, async (c) => {
    const s = await service.session(c);
    const body = await readJson<{ name: string; days: number }>(c);
    const issued = await service.issueMember(s, body.name, body.days);
    if (!issued.ok) return c.json({ error: issued.error }, 400);
    const { token, jti, expiresAt } = issued;
    return noStore(c.json({ token, jti, expiresAt }));
  });

  app.post(`${base}/manage/tokens/:jti/revoke`, async (c) => {
    const jti = c.req.param("jti");
    if (!(await service.revokeToken(await service.session(c), jti))) {
      return c.json({ error: "not_found" }, 404);
    }
    return c.json({ revoked: jti });
  });
}
