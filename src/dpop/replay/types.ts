export interface ReplayStore {
  markOnce(jti: string, expiresAt: number): Promise<boolean>;
}
