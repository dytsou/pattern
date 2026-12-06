import { css } from "hono/css";

/** A centered single column, for login and error pages. */
export const narrow: Promise<string> = css`
  width: min(28rem, 100%);
  margin: 10vh auto 0;
  display: grid;
  gap: 12px;
  h1 {
    margin: 0;
    font-size: 1.4rem;
  }
`;

/** The management page column. */
export const wide: Promise<string> = css`
  max-width: 64rem;
  margin: 0 auto;
  display: grid;
  gap: 28px;
  h1 {
    margin: 0;
    font-size: 1.5rem;
  }
  h2 {
    margin: 0 0 12px;
    font-size: 1.1rem;
  }
`;

export const pageHeader: Promise<string> = css`
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: baseline;
  justify-content: space-between;
`;

export const muted: Promise<string> = css`
  color: var(--muted);
`;
