import { css } from "hono/css";

export const list: Promise<string> = css`
  display: grid;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
`;

export const item: Promise<string> = css`
  display: grid;
  gap: 10px;
  padding: 12px 0;
  border-bottom: 1px solid var(--line);
`;

export const controls: Promise<string> = css`
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: end;
`;

export const grantArea: Promise<string> = css`
  min-width: 16rem;
  flex: 1 1 16rem;
`;
