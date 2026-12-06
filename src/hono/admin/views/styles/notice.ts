import { css } from "hono/css";

export const error: Promise<string> = css`
  color: var(--bad);
  margin: 0;
`;

/** The freshly issued token, shown once. */
export const issued: Promise<string> = css`
  display: grid;
  gap: 8px;
  margin-top: 14px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
`;

/** Keeps the copy button at its natural width under the token. */
export const copyRow: Promise<string> = css`
  display: flex;
  justify-content: flex-start;
`;
