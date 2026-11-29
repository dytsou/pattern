import { css } from "hono/css";

/** Lets a wide table scroll on its own instead of the page. */
export const scroller = css`
  overflow-x: auto;
`;

export const table = css`
  width: 100%;
  border-collapse: collapse;
  font-size: 0.9rem;
  th,
  td {
    text-align: left;
    padding: 8px 10px;
    border-bottom: 1px solid var(--line);
    vertical-align: top;
  }
  th {
    font-weight: 600;
    color: var(--muted);
  }
`;

export const grants = css`
  white-space: pre-line;
`;

export const active = css`
  color: var(--ok);
`;

export const revoked = css`
  color: var(--bad);
`;
