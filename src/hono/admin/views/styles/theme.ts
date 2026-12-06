import { css } from "hono/css";

/** Page-wide tokens and element defaults. Applied once, on <body>. */
export const theme: Promise<string> = css`
  :-hono-global {
    :root {
      color-scheme: light dark;
      font-family: system-ui, sans-serif;
      --line: color-mix(in srgb, currentColor 18%, transparent);
      --muted: color-mix(in srgb, currentColor 60%, transparent);
      --ok: #2e7d32;
      --bad: #c62828;
      --radius: 6px;
    }
    body {
      margin: 0;
      padding: 24px 16px 48px;
    }
    a {
      color: inherit;
    }
    code {
      font-size: 0.8rem;
    }
  }
`;
