import { css } from "hono/css";

export const button: Promise<string> = css`
  font: inherit;
  padding: 7px 14px;
  cursor: pointer;
  white-space: nowrap;
`;

export const input: Promise<string> = css`
  font: inherit;
  padding: 7px 9px;
  min-width: 0;
`;

export const tokenArea: Promise<string> = css`
  font: 12px ui-monospace, monospace;
  padding: 8px;
  min-height: 7rem;
  resize: vertical;
`;

/** Inline row of labelled fields with the submit button at the end. */
export const inlineForm: Promise<string> = css`
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: end;
`;

export const field: Promise<string> = css`
  display: grid;
  gap: 4px;
  font-size: 0.85rem;
  color: var(--muted);
`;

export const daysInput: Promise<string> = css`
  width: 7rem;
`;
