import type { Env } from "hono";
import { intersectGrants } from "../../intersect.js";
import type { RequestStore, TokenRequest } from "../../store/requests.js";
import { DAY, now } from "./clock.js";
import { parseGrantLines, parseGrants } from "./grants.js";
import { clampDays } from "./http.js";
import type { AdminConfig } from "./options.js";
import { openToken, sealToken } from "./seal.js";
import type {
  Claimed,
  RequestInput,
  RequestOrigin,
  Session,
} from "./session.js";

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

/** Writes a decision. Only a pending request can be decided, so the compare-and-set is from pending. */
async function decideOnce(
  requests: RequestStore,
  next: TokenRequest,
): Promise<boolean> {
  if (requests.compareAndSetStatus) {
    return requests.compareAndSetStatus(next.id, "pending", next);
  }
  await requests.put(next);
  return true;
}

async function takeByDelete(
  requests: RequestStore,
  id: string,
  r: TokenRequest,
): Promise<TokenRequest> {
  await requests.delete(id);
  return r;
}

export function createRequestService<E extends Env>(config: AdminConfig<E>) {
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
    const taken = requests.take
      ? await requests.take(id)
      : await takeByDelete(requests, id, r);
    if (!taken?.approvedToken) return null;
    const token = await openToken(taken.approvedToken, s.keys, taken.id);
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
      const denied = await decideOnce(requests, {
        ...r,
        status: "denied",
        expiresAt: now() + APPROVAL_TTL,
      });
      return denied ? { ok: true } : { ok: false, error: "already_decided" };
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

    const approved = await decideOnce(requests, {
      ...r,
      status: "approved",
      approvedGrants: grants,
      approvedDays,
      approvedToken: await sealToken(issued.token, s.keys, r.id),
      expiresAt: now() + APPROVAL_TTL,
    });
    if (!approved) {
      await s.pattern.revoke(issued.claims.jti, { cascade: false });
      return { ok: false, error: "already_decided" };
    }
    return { ok: true };
  };

  return { createRequest, pollRequest, listRequests, decideRequest };
}
