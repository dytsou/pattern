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
