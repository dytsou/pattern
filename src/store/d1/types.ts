/** Minimal D1 surface used by the adapter. */
export interface D1Like {
  prepare(query: string): {
    bind(...values: unknown[]): {
      first<T = Record<string, unknown>>(): Promise<T | null>;
      run(): Promise<unknown>;
      all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
    };
  };
}

export type Row = {
  jti: string;
  parent_jti: string | null;
  kind: string;
  expires_at: number;
  revoked_at: number | null;
};
