import { Style } from "hono/css";
import { raw } from "hono/html";
import type { Child, FC } from "hono/jsx";
import type { AdminMessages } from "../messages.js";
import { theme } from "./styles/theme.js";

/** Document shell. <Style /> emits the CSS of every component rendered below it. */
export const Layout: FC<{
  m: AdminMessages;
  title: string;
  children?: Child;
}> = ({ m, title, children }) => (
  <>
    {raw("<!doctype html>")}
    <html lang={m.lang}>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex" />
        <title>{title}</title>
        <Style />
      </head>
      <body class={theme}>{children}</body>
    </html>
  </>
);
