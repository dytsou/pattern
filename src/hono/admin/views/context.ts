import type { AdminMessages } from "../messages.js";

/** What a view renders with: the locale's messages and the admin base path. */
export interface ViewCtx {
  m: AdminMessages;
  base: string;
}
