import { css } from "hono/css";

export const list = css`
  display: grid;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
`;

export const item = css`
  display: grid;
  gap: 10px;
  padding: 12px 0;
  border-bottom: 1px solid var(--line);
`;

export const controls = css`
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: end;
`;

export const grantArea = css`
  min-width: 16rem;
  flex: 1 1 16rem;
`;
