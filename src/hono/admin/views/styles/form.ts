import { css } from "hono/css";

export const button = css`
  font: inherit;
  padding: 7px 14px;
  cursor: pointer;
  white-space: nowrap;
`;

export const input = css`
  font: inherit;
  padding: 7px 9px;
  min-width: 0;
`;

export const tokenArea = css`
  font: 12px ui-monospace, monospace;
  padding: 8px;
  min-height: 7rem;
  resize: vertical;
`;

/** Inline row of labelled fields with the submit button at the end. */
export const inlineForm = css`
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: end;
`;

export const field = css`
  display: grid;
  gap: 4px;
  font-size: 0.85rem;
  color: var(--muted);
`;

export const daysInput = css`
  width: 7rem;
`;
