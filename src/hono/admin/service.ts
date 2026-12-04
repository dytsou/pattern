import type { Context, Env } from "hono";
import { intersectGrants } from "../../intersect.js";
import { createPattern, type Pattern } from "../../pattern.js";
import { lookupRole } from "../../roles.js";
import type { RequestStore, TokenRequest } from "../../store/requests.js";
import type { TokenRecord } from "../../store/types.js";
import type { Grant, HttpMethod, TokenClaims } from "../../types.js";
import { clampDays } from "./http.js";
import type { AdminConfig, ListableTokenStore } from "./options.js";
import { openToken, sealToken } from "./seal.js";
import { rolesFor } from "./roles-config.js";

const DAY = 86400;
const now = () => Math.floor(Date.now() / 1000);

/** How long a request waits for a decision. */
const REQUEST_TTL = 30 * 60;
/** How long an approved request waits to be claimed. */
const APPROVAL_TTL = 10 * 60;
/**
 * Pending requests kept at once. Requests are anonymous, so the oldest pending one is evicted
 * to make room. The count is approximate under concurrency.
 */
const MAX_PENDING = 50;
const MAX_PENDING_PER_CLIENT = 5;
const MAX_USER_AGENT = 200;
const MAX_NAME = 100;
const MAX_GRANTS = 50;
const METHODS: readonly string[] = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
];

/** Per-request state: the pattern instance, and the caller once the gate has let them in. */
export interface Session {
  pattern: Pattern;
  store: ListableTokenStore;
  token: string;
  claims?: TokenClaims;
  keys: readonly string[];
}

export interface RequestOrigin {
  clientIp?: string;
  userAgent?: string;
}

export type Issued =
  | { ok: true; token: string; jti: string; expiresAt: number }
  | { ok: false; error: string };

export type Claimed =
  | { status: "pending"; expiresAt: number }
  | { status: "denied" }
  | { status: "approved"; token: string; jti: string; expiresAt: number };

export type RequestInput = {
  name?: unknown;
  days?: unknown;
  grants?: unknown;
};

/** Grants from JSON, `[{ method, path }]`. Null when any entry is malformed. */
export function parseGrants(value: unknown): Grant[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  if (value.length > MAX_GRANTS) return null;
  const grants: Grant[] = [];
  for (const entry of value) {
    const { method, path } = (entry ?? {}) as {
      method?: unknown;
      path?: unknown;
    };
    if (typeof method !== "string" || typeof path !== "string") return null;
    const upper = method.toUpperCase();
    if (!METHODS.includes(upper) || !path.startsWith("/")) return null;
    grants.push({ method: upper as HttpMethod, path });
  }
  return grants;
}

/** Grants from the admin form: one `METHOD /path` per line. Null when a line is malformed. */
export function parseGrantLines(text: string): Grant[] | null {
  const entries = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .map((line) => {
      const parts = line.split(/\s+/);
      return parts.length === 2 ? { method: parts[0], path: parts[1] } : null;
    });
  return parseGrants(entries);
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return hex(new Uint8Array(digest));
}

function newPollSecret(): string {
  return hex(crypto.getRandomValues(new Uint8Array(32)));
}

function hex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Token operations behind both the management page and the JSON API. */
export function createService<E extends Env>(config: AdminConfig<E>) {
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

  /* ---- Token requests: anyone asks, an owner approves, the requester claims. ---- */

  /** Records an anonymous request. Its grants may not exceed the member grants. */
  const createRequest = async (
    requests: RequestStore,
    input: RequestInput,
    origin: RequestOrigin = {},
  ): Promise<
    | { ok: true; id: string; pollSecret: string; expiresAt: number }
    | { ok: false; error: string }
  > => {
    const name = typeof input.name === "string" ? input.name.trim() : "";
    if (!name) return { ok: false, error: "name_required" };
    if (name.length > MAX_NAME) return { ok: false, error: "name_too_long" };

    let grants = config.member.grants;
    if (input.grants !== undefined) {
      const parsed = parseGrants(input.grants);
      if (!parsed) return { ok: false, error: "invalid_grants" };
      if (!intersectGrants(config.member.grants, parsed).ok) {
        return { ok: false, error: "exceeds_member_grants" };
      }
      grants = parsed;
    }

    // Make room by evicting the oldest pending requests, so a flood cannot lock out new
    // requesters for the whole wait.
    let open = (await requests.list())
      .filter((r) => r.status === "pending" && r.expiresAt > now())
      .sort((a, b) => a.createdAt - b.createdAt);
    if (origin.clientIp) {
      const mine = open.filter((r) => r.clientIp === origin.clientIp);
      const evict = new Set(
        mine
          .slice(0, Math.max(0, mine.length - MAX_PENDING_PER_CLIENT + 1))
          .map((r) => r.id),
      );
      for (const id of evict) await requests.delete(id);
      open = open.filter((r) => !evict.has(r.id));
    }
    const excess = open.length - MAX_PENDING + 1;
    for (const old of open.slice(0, Math.max(0, excess))) {
      await requests.delete(old.id);
    }

    const pollSecret = newPollSecret();
    const request: TokenRequest = {
      id: crypto.randomUUID(),
      pollHash: await sha256Hex(pollSecret),
      name,
      days: Math.min(
        clampDays(input.days, config.member.days),
        config.member.days,
      ),
      grants,
      status: "pending",
      createdAt: Date.now(),
      expiresAt: now() + REQUEST_TTL,
      ...(origin.clientIp ? { clientIp: origin.clientIp } : {}),
      ...(origin.userAgent
        ? { userAgent: origin.userAgent.slice(0, MAX_USER_AGENT) }
        : {}),
    };
    await requests.put(request);
    return {
      ok: true,
      id: request.id,
      pollSecret,
      expiresAt: request.expiresAt,
    };
  };

  /**
   * The requester's poll. The secret must match, and anything that does not (including an
   * unknown or expired id) reads as `null`, so ids cannot be probed. An approved token is
   * handed over once: the record is deleted first, and the token is checked again, since the
   * approving owner may have been revoked in the meantime.
   */
  const pollRequest = async (
    s: Session,
    requests: RequestStore,
    id: string,
    pollSecret: string,
  ): Promise<Claimed | null> => {
    const r = await requests.get(id);
    if (!r || r.expiresAt <= now()) return null;
    // Comparing digests: a mismatch reveals nothing useful about the secret.
    if ((await sha256Hex(pollSecret)) !== r.pollHash) return null;
    if (r.status === "pending") {
      return { status: "pending", expiresAt: r.expiresAt };
    }
    if (r.status === "denied") return { status: "denied" };

    // Known limit: two polls that read the record before the delete lands can both get the
    // same token. That is the same token twice, never two different ones.
    await requests.delete(id);
    if (!r.approvedToken) return null;
    const token = await openToken(r.approvedToken, s.keys, r.id);
    if (!token) return null;
    const checked = await s.pattern.verify(token);
    if (!checked.ok) return null;
    return {
      status: "approved",
      token,
      jti: checked.claims.jti,
      expiresAt: checked.claims.exp,
    };
  };

  /** Requests still waiting or approved, newest first. */
  const listRequests = async (
    requests: RequestStore,
  ): Promise<TokenRequest[]> =>
    (await requests.list())
      .filter((r) => r.expiresAt > now())
      .sort((a, b) => b.createdAt - a.createdAt);

  /**
   * The owner's decision. Approval may change the grants and the days, but the grants must stay
   * within the member grants. The approved token is issued as a child of the approving owner's
   * token, so it can never outlive that owner, and revoking the owner revokes it too.
   *
   * Deciding is not atomic (KV has no compare-and-set). Two owners deciding the same request at
   * once is last-write-wins. Deciding again after a decision is refused.
   */
  const decideRequest = async (
    s: Session,
    requests: RequestStore,
    id: string,
    decision: { action: "approve" | "deny"; grants?: string; days?: number },
  ): Promise<{ ok: true } | { ok: false; error: string }> => {
    const r = await requests.get(id);
    if (!r || r.expiresAt <= now()) return { ok: false, error: "not_found" };
    if (r.status !== "pending") return { ok: false, error: "already_decided" };

    if (decision.action === "deny") {
      await requests.put({
        ...r,
        status: "denied",
        expiresAt: now() + APPROVAL_TTL,
      });
      return { ok: true };
    }

    const grants = parseGrantLines(decision.grants ?? "");
    if (!grants) return { ok: false, error: "invalid_grants" };
    if (!intersectGrants(config.member.grants, grants).ok) {
      return { ok: false, error: "exceeds_member_grants" };
    }
    const approvedDays = Math.min(
      clampDays(decision.days, r.days),
      config.member.days,
    );
    const issued = await s.pattern.issue({
      parent: s.token,
      name: r.name,
      kind: "access",
      grants,
      expiresAt: Math.floor(
        Math.min(now() + approvedDays * DAY, s.claims?.exp ?? 0),
      ),
    });
    if (!issued.ok) return { ok: false, error: issued.reason };

    await requests.put({
      ...r,
      status: "approved",
      approvedGrants: grants,
      approvedDays,
      approvedToken: await sealToken(issued.token, s.keys, r.id),
      expiresAt: now() + APPROVAL_TTL,
    });
    return { ok: true };
  };

  return {
    session,
    hasActiveOwner,
    mintOwner,
    listTokens,
    issueMember,
    revokeToken,
    createRequest,
    pollRequest,
    listRequests,
    decideRequest,
  };
}

export type AdminService<E extends Env> = ReturnType<typeof createService<E>>;
