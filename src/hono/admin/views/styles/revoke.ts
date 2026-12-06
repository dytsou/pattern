import { css } from "hono/css";

/** A disclosure that reveals the confirm button, so revoking takes two deliberate clicks. */
export const disclosure: Promise<string> = css`
  summary {
    cursor: pointer;
    list-style: none;
    display: inline-block;
    padding: 7px 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    white-space: nowrap;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  &[open] summary {
    color: var(--muted);
  }
  form {
    margin-top: 6px;
  }
`;
