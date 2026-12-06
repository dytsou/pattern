import type { ReplayStore } from "../dpop/replay.js";
import type { D1Like } from "./types.js";

export class D1ReplayStore implements ReplayStore {
  constructor(private readonly db: D1Like) {}

  async markOnce(jti: string, expiresAt: number): Promise<boolean> {
    const result = await this.db
      .prepare(
        "INSERT OR IGNORE INTO pattern_dpop_jti (jti, expires_at) VALUES (?, ?)",
      )
      .bind(jti, expiresAt)
      .run();
    return (result.meta?.changes ?? 0) === 1;
  }

  async purgeExpired(now: number): Promise<void> {
    await this.db
      .prepare("DELETE FROM pattern_dpop_jti WHERE expires_at <= ?")
      .bind(now)
      .run();
  }
}
