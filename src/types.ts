export type HttpMethod =
  | "GET"
  | "POST"
  | "PUT"
  | "PATCH"
  | "DELETE"
  | "HEAD"
  | "OPTIONS";

export type TokenKind = "access" | "delegation";

/** One allowlist grant — joint (method, path-pattern). */
export interface Grant {
  method: HttpMethod;
  path: string;
}

export interface TokenClaims {
  jti: string;
  kind: TokenKind;
  grants: Grant[];
  /** Paths/methods this delegation token may pass to children. Access tokens omit or empty. */
  delegatable?: Grant[];
  exp: number; // unix seconds
  depth: number;
  maxDepth: number;
  parentJti?: string;
  name?: string;
  /** Stamped when using EpochTokenStore; must match store.currentEpoch(). */
  epoch?: number;
  aud?: string;
  /**
   * Confirmation claim (RFC 7800). `jkt` is the JWK thumbprint of the key the holder must prove
   * possession of. The core carries and signs the claim; proof checking belongs to the caller.
   * A child keeps its parent's binding and can never drop it or switch it to another key.
   */
  cnf?: { jkt: string };
  /**
   * Named role. When set, `grants` and `delegatable` are not taken from the token:
   * `Pattern.verify` fills them from the `roles` option at verify time, so changing a
   * role's grants applies to every token already issued with it.
   */
  role?: string;
}

/** What a role may do. Looked up by name on every verify. */
export interface RoleDefinition {
  grants: Grant[];
  /** Delegation tokens only: what children may get. Default `grants`. */
  delegatable?: Grant[];
}

export type Roles = Record<string, RoleDefinition>;

export type Decision =
  | { allow: true; claims: TokenClaims }
  | { allow: false; reason: DenyReason };

export type DenyReason =
  | "missing_token"
  | "invalid_token"
  | "expired"
  | "revoked"
  | "method_not_allowed"
  | "path_not_allowed"
  | "not_delegatable";

export interface AttenuationDiff {
  excessGrants: Grant[];
  expiryTooLong: boolean;
  depthExceeded: boolean;
}

interface IssueRequestBase {
  parent: string; // raw parent token
  name?: string;
  kind?: TokenKind;
  expiresAt: number; // unix seconds
  maxDepth?: number;
  cnf?: { jkt: string };
}

/**
 * Either explicit `grants` (and optional `delegatable`), or a `role` whose grants and
 * delegatable come from the `roles` option. The two cannot be mixed.
 */
export type IssueRequest = IssueRequestBase &
  (
    | { role?: undefined; grants: Grant[]; delegatable?: Grant[] }
    | { role: string; grants?: undefined; delegatable?: undefined }
  );

export type IssueResult =
  | { ok: true; token: string; claims: TokenClaims }
  | { ok: false; reason: string; diff?: AttenuationDiff };
