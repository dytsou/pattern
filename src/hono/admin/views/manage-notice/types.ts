/** What a POST to the management page produced, shown on that page. */
export type ManageNotice =
  | { kind: "issued"; token: string; name: string }
  | { kind: "error"; message: string }
  | { kind: "decision_error"; message: string };

/** A notice as the view draws it: a failure line, or the issued token. */
export type NoticeView =
  | { kind: "failed"; title: string; message: string }
  | { kind: "issued"; label: string; name: string; token: string };
