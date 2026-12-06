import type { Context, Env } from "hono";
import { createPattern } from "../../pattern.js";
import { lookupRole } from "../../roles.js";
import type { TokenRecord } from "../../store/types.js";
import { DAY, now } from "./clock.js";
import { clampDays } from "./http.js";
import type { AdminConfig } from "./options.js";
import { createRequestService } from "./request-service.js";
import { rolesFor } from "./roles-config.js";
import type { Issued, Session } from "./session.js";
import type { AdminService } from "./service/types.js";

export type {
  Claimed,
  Issued,
  RequestInput,
  RequestOrigin,
  Session,
} from "./session.js";

/** Token operations behind both the management page and the JSON API. */
export function createService<E extends Env>(
  config: AdminConfig<E>,
): AdminService<E> {
  const sessions = new WeakMap<Request, Session>();
  /* Owner and member tokens carry only a role name. Their grants come from this
     config, which is fixed when patternAdmin() is called. Changing `owner`/`member`
     grants and redeploying therefore applies to tokens already issued: no
     re-bootstrap, no reissue. Tokens issued before the role change keep the
     grants they were signed with. */
  const roles = rolesFor(config);

  const session = async (c: Context<E>): Promise<Session> => {
    let s = sessions.get(c.req.raw);
    if (!s) {
      const store = config.store(c);
      const secret = config.secret(c);
      const previous = config.previousSecrets?.(c) ?? [];
      const pattern = await createPattern({
        secret,
        previousSecrets: previous,
        store,
        roles,
        audience: config.audience,
      });
      s = { store, pattern, token: "", keys: [secret, ...previous] };
      sessions.set(c.req.raw, s);
    }
    return s;
  };

  const hasActiveOwner = async (s: Session): Promise<boolean> =>
    (await s.store.list()).some(
      (r) => r.role === "owner" && !r.revokedAt && r.expiresAt > now(),
    );

  const mintOwner = (s: Session, name: string | undefined, days: unknown) =>
    s.pattern.mintRoot({
      name: name?.trim() || "owner",
      kind: "delegation",
      role: "owner",
      exp: now() + clampDays(days, config.owner.days) * DAY,
      maxDepth: 1,
    });

  /** Role tokens are listed with their role's current grants, as verify resolves them. */
  const listTokens = async (s: Session): Promise<TokenRecord[]> =>
    [...(await s.store.list())]
      .map((r) => {
        const role = lookupRole(roles, r.role);
        if (!role) return r;
        return {
          ...r,
          grants: role.grants,
          delegatable:
            r.kind === "delegation"
              ? (role.delegatable ?? role.grants)
              : undefined,
        };
      })
      .sort((a, b) => b.expiresAt - a.expiresAt);

  /** Issues a member token under the caller, never outliving the caller's token. */
  const issueMember = async (
    s: Session,
    name: string | undefined,
    days: unknown,
  ): Promise<Issued> => {
    const trimmed = name?.trim();
    if (!trimmed) return { ok: false, error: "name_required" };
    const expiresAt = Math.min(
      now() + clampDays(days, config.member.days) * DAY,
      s.claims?.exp ?? 0,
    );
    const issued = await s.pattern.issue({
      parent: s.token,
      name: trimmed,
      kind: "access",
      role: "member",
      expiresAt,
    });
    return issued.ok
      ? { ok: true, token: issued.token, jti: issued.claims.jti, expiresAt }
      : { ok: false, error: issued.reason };
  };

  /** Revokes a registered token and everything it issued. False when the jti is unknown. */
  const revokeToken = async (s: Session, jti: string): Promise<boolean> => {
    if (!jti || !(await s.store.get(jti))) return false;
    await s.pattern.revoke(jti, { cascade: true });
    return true;
  };

  return {
    session,
    hasActiveOwner,
    mintOwner,
    listTokens,
    issueMember,
    revokeToken,
    ...createRequestService(config),
  };
}
export type { AdminService } from "./service/types.js";
