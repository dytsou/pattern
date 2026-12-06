import type { RequestStore, TokenRequest } from "../../../store/requests.js";
import type {
  RequestInput,
  RequestOrigin,
  Session,
  Claimed,
} from "../session.js";

/** Token-request operations shared by the management page and the JSON API. */
export interface RequestService {
  createRequest(
    requests: RequestStore,
    input: RequestInput,
    origin?: RequestOrigin,
  ): Promise<
    | { ok: true; id: string; pollSecret: string; expiresAt: number }
    | { ok: false; error: string }
  >;
  pollRequest(
    s: Session,
    requests: RequestStore,
    id: string,
    pollSecret: string,
  ): Promise<Claimed | null>;
  listRequests(requests: RequestStore): Promise<TokenRequest[]>;
  decideRequest(
    s: Session,
    requests: RequestStore,
    id: string,
    decision: { action: "approve" | "deny"; grants?: string; days?: number },
  ): Promise<{ ok: true } | { ok: false; error: string }>;
}
