import { type ManageNotice } from "../manage-notice.js";

/** Splits the notice: a decision error sits under the requests, anything else under the issue form. */
export function useManageNotices(notice: ManageNotice | undefined): {
  issueNotice: ManageNotice | undefined;
  decisionNotice: ManageNotice | undefined;
} {
  const decisionNotice = notice?.kind === "decision_error" ? notice : undefined;
  const issueNotice =
    notice && decisionNotice === undefined ? notice : undefined;
  return { issueNotice, decisionNotice };
}
