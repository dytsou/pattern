import { css } from "hono/css";

export const error = css`
  color: var(--bad);
  margin: 0;
`;

/** The freshly issued token, shown once. */
export const issued = css`
  display: grid;
  gap: 8px;
  margin-top: 14px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
`;

/** Keeps the copy button at its natural width under the token. */
export const copyRow = css`
  display: flex;
  justify-content: flex-start;
`;
