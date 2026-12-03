import type { FC } from "hono/jsx";
import type { AdminMessages } from "../messages.js";
import { CopyButton } from "./copy-button.js";
import { tokenArea } from "./styles/form.js";
import { copyRow, error, issued } from "./styles/notice.js";

/** What a POST to the management page produced, shown under the issue form. */
export type ManageNotice =
  | { kind: "issued"; token: string; name: string }
  | { kind: "error"; message: string }
  | { kind: "decision_error"; message: string };

export const IssueNotice: FC<{ m: AdminMessages; notice: ManageNotice }> = ({
  m,
  notice,
}) => {
  if (notice.kind === "error") {
    return (
      <p class={error} role="alert">
        {m.issueFailed}
        {notice.message}
      </p>
    );
  }
  if (notice.kind === "decision_error") {
    return (
      <p class={error} role="alert">
        {m.decideFailed}
        {notice.message}
      </p>
    );
  }
  return (
    <div class={issued} role="status">
      <strong>
        {m.issuedOnce} · {notice.name}
      </strong>
      <textarea
        id="issued-token"
        class={tokenArea}
        readonly
        aria-label={m.issuedOnce}
      >
        {notice.token}
      </textarea>
      <div class={copyRow}>
        <CopyButton m={m} target="issued-token" />
      </div>
    </div>
  );
};
