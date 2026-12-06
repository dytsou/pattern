import type {
  RequestStore,
  TokenRequest,
  TokenRequestStatus,
} from "@dytsou/pattern";

export interface D1Changes {
  meta?: { changes?: number };
}

export interface D1Like {
  prepare(query: string): {
    bind(...values: unknown[]): {
      first<T = Record<string, unknown>>(): Promise<T | null>;
      run(): Promise<D1Changes>;
      all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
    };
  };
}

type Row = {
  id: string;
  poll_hash: string;
  name: string;
  days: number;
  grants: string;
  status: TokenRequestStatus;
  created_at: number;
  expires_at: number;
  approved_grants: string | null;
  approved_days: number | null;
  approved_token: string | null;
  client_ip: string | null;
  user_agent: string | null;
};

const COLUMNS =
  "id, poll_hash, name, days, grants, status, created_at, expires_at, approved_grants, approved_days, approved_token, client_ip, user_agent";

function toValues(r: TokenRequest): unknown[] {
  return [
    r.id,
    r.pollHash,
    r.name,
    r.days,
    JSON.stringify(r.grants),
    r.status,
    r.createdAt,
    r.expiresAt,
    r.approvedGrants ? JSON.stringify(r.approvedGrants) : null,
    r.approvedDays ?? null,
    r.approvedToken ?? null,
    r.clientIp ?? null,
    r.userAgent ?? null,
  ];
}

function fromRow(row: Row): TokenRequest {
  return {
    id: row.id,
    pollHash: row.poll_hash,
    name: row.name,
    days: row.days,
    grants: JSON.parse(row.grants),
    status: row.status,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    ...(row.approved_grants
      ? { approvedGrants: JSON.parse(row.approved_grants) }
      : {}),
    ...(row.approved_days !== null ? { approvedDays: row.approved_days } : {}),
    ...(row.approved_token ? { approvedToken: row.approved_token } : {}),
    ...(row.client_ip ? { clientIp: row.client_ip } : {}),
    ...(row.user_agent ? { userAgent: row.user_agent } : {}),
  };
}

const PLACEHOLDERS = Array.from({ length: 13 }, () => "?").join(", ");

export class D1RequestStore implements RequestStore {
  constructor(private readonly db: D1Like) {}

  async put(request: TokenRequest): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO pattern_requests (${COLUMNS}) VALUES (${PLACEHOLDERS})
         ON CONFLICT(id) DO UPDATE SET
           poll_hash=excluded.poll_hash, name=excluded.name, days=excluded.days,
           grants=excluded.grants, status=excluded.status, created_at=excluded.created_at,
           expires_at=excluded.expires_at, approved_grants=excluded.approved_grants,
           approved_days=excluded.approved_days, approved_token=excluded.approved_token,
           client_ip=excluded.client_ip, user_agent=excluded.user_agent`,
      )
      .bind(...toValues(request))
      .run();
  }

  async get(id: string): Promise<TokenRequest | null> {
    const row = await this.db
      .prepare(`SELECT ${COLUMNS} FROM pattern_requests WHERE id = ?`)
      .bind(id)
      .first<Row>();
    return row ? fromRow(row) : null;
  }

  async delete(id: string): Promise<void> {
    await this.db
      .prepare("DELETE FROM pattern_requests WHERE id = ?")
      .bind(id)
      .run();
  }

  async list(): Promise<TokenRequest[]> {
    const { results } = await this.db
      .prepare(`SELECT ${COLUMNS} FROM pattern_requests`)
      .bind()
      .all<Row>();
    return results.map(fromRow);
  }

  async compareAndSetStatus(
    id: string,
    from: TokenRequestStatus,
    next: TokenRequest,
  ): Promise<boolean> {
    const result = await this.db
      .prepare(
        `UPDATE pattern_requests
         SET status = ?, approved_grants = ?, approved_days = ?, approved_token = ?, expires_at = ?
         WHERE id = ? AND status = ?`,
      )
      .bind(
        next.status,
        next.approvedGrants ? JSON.stringify(next.approvedGrants) : null,
        next.approvedDays ?? null,
        next.approvedToken ?? null,
        next.expiresAt,
        id,
        from,
      )
      .run();
    return (result.meta?.changes ?? 0) === 1;
  }

  async take(id: string): Promise<TokenRequest | null> {
    const row = await this.db
      .prepare(`DELETE FROM pattern_requests WHERE id = ? RETURNING ${COLUMNS}`)
      .bind(id)
      .first<Row>();
    return row ? fromRow(row) : null;
  }

  async purgeExpired(now: number): Promise<void> {
    await this.db
      .prepare("DELETE FROM pattern_requests WHERE expires_at <= ?")
      .bind(now)
      .run();
  }
}
