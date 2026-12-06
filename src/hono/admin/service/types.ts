import type { Env, Context } from "hono";
import { type RequestService } from "../request-service.js";
import type { Session, Issued } from "../session.js";
import { type Pattern } from "../../../pattern.js";
import type { TokenRecord } from "../../../store/types.js";

export interface AdminService<E extends Env> extends RequestService {
  session(c: Context<E>): Promise<Session>;
  hasActiveOwner(s: Session): Promise<boolean>;
  mintOwner(
    s: Session,
    name: string | undefined,
    days: unknown,
  ): ReturnType<Pattern["mintRoot"]>;
  listTokens(s: Session): Promise<TokenRecord[]>;
  issueMember(
    s: Session,
    name: string | undefined,
    days: unknown,
  ): Promise<Issued>;
  revokeToken(s: Session, jti: string): Promise<boolean>;
}
