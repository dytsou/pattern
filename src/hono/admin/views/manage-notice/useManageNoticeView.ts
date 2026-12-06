import type { ManageNotice, NoticeView } from "./types.js";
import type { ViewCtx } from "../context.js";

/** Chooses the wording for a notice from the locale's messages. */
export function useManageNoticeView(
  notice: ManageNotice,
  m: ViewCtx["m"],
): NoticeView {
  if (notice.kind === "issued")
    return {
      kind: "issued",
      label: m.issuedOnce,
      name: notice.name,
      token: notice.token,
    };
  const title = notice.kind === "error" ? m.issueFailed : m.decideFailed;
  return { kind: "failed", title, message: notice.message };
}
