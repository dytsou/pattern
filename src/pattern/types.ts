import type {
  TokenKind,
  Grant,
  Roles,
  TokenClaims,
  DenyReason,
  HttpMethod,
  Decision,
  IssueRequest,
  IssueResult,
} from "../types.js";
import { type TokenStore } from "../store/index.js";

export interface StaticRootBase {
  name?: string;
  kind?: TokenKind;
  /** unix seconds; default now+1y */
  exp?: number;
  maxDepth?: number;
  cnf?: { jkt: string };
}

/**
 * Either explicit `grants` (and optional `delegatable`), or a `role` whose grants and
 * delegatable come from the `roles` option on every verify. The two cannot be mixed.
 */
export type StaticRoot = StaticRootBase &
  (
    | { role?: undefined; grants: Grant[]; delegatable?: Grant[] }
    | { role: string; grants?: undefined; delegatable?: undefined }
  );

export interface CreatePatternOptions {
  secret: string;
  previousSecrets?: readonly string[];
  audience?: string;
  store?: TokenStore;
  roots?: StaticRoot[];
  /**
   * Named grant sets for role tokens. A token minted or issued with `role` is
   * resolved against this map on every verify, so editing a role here changes what
   * its existing tokens may do without reissuing them. A token whose role is
   * missing fails as `invalid_token`.
   */
  roles?: Roles;
}

export interface Pattern {
  secret: string;
  store: TokenStore;
  roots: { name?: string; token: string; claims: TokenClaims }[];
  verify(
    raw: string,
    now?: number,
  ): Promise<
    { ok: true; claims: TokenClaims } | { ok: false; reason: DenyReason }
  >;
  decide(
    rawToken: string | null,
    method: HttpMethod,
    path: string,
    now?: number,
  ): Promise<Decision>;
  issue(req: IssueRequest, now?: number): Promise<IssueResult>;
  revoke(jti: string, opts?: { cascade?: boolean }): Promise<void>;
  mintRoot(root: StaticRoot): Promise<{ token: string; claims: TokenClaims }>;
}
