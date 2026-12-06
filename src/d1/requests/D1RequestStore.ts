import { COLUMNS, PLACEHOLDERS, toValues, fromRow } from "./helpers.js";
import type { Row } from "./types.js";
import type {
  RequestStore,
  TokenRequest,
  TokenRequestStatus,
} from "../../store/requests.js";
import type { D1Like } from "../types.js";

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
