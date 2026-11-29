import type { Context, Env } from "hono";
import { createPattern, type Pattern } from "../../pattern.js";
import type { TokenRecord } from "../../store/types.js";
import type { TokenClaims } from "../../types.js";
import { clampDays } from "./http.js";
import type { AdminConfig, ListableTokenStore } from "./options.js";

const DAY = 86400;
const now = () => Math.floor(Date.now() / 1000);

/** Per-request state: the pattern instance, and the caller once the gate has let them in. */
export interface Session {
  pattern: Pattern;
  store: ListableTokenStore;
  token: string;
  claims?: TokenClaims;
}

export type Issued =
  | { ok: true; token: string; jti: string; expiresAt: number }
  | { ok: false; error: string };

/** Token operations behind both the management page and the JSON API. */
export function createService<E extends Env>(config: AdminConfig<E>) {
  const sessions = new WeakMap<Request, Session>();

  const session = async (c: Context<E>): Promise<Session> => {
    let s = sessions.get(c.req.raw);
    if (!s) {
      const store = config.store(c);
      const pattern = await createPattern({ secret: config.secret(c), store });
      s = { store, pattern, token: "" };
      sessions.set(c.req.raw, s);
    }
    return s;
  };

  const mintOwner = (s: Session, name: string | undefined, days: unknown) =>
    s.pattern.mintRoot({
      name: name?.trim() || "owner",
      kind: "delegation",
      grants: config.owner.grants,
      delegatable: config.member.grants,
      exp: now() + clampDays(days, config.owner.days) * DAY,
      maxDepth: 1,
    });

  const listTokens = async (s: Session): Promise<TokenRecord[]> =>
    [...(await s.store.list())].sort((a, b) => b.expiresAt - a.expiresAt);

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
      grants: config.member.grants,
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

  return { session, mintOwner, listTokens, issueMember, revokeToken };
}

export type AdminService<E extends Env> = ReturnType<typeof createService<E>>;
