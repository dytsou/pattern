import type { FC } from "hono/jsx";
import type { ViewCtx } from "./context.js";
import { CopyButton } from "./copy-button.js";
import { tokenArea } from "./styles/form.js";
import { copyRow, error, issued } from "./styles/notice.js";

/** What a POST to the management page produced, shown on that page. */
export type ManageNotice =
  | { kind: "issued"; token: string; name: string }
  | { kind: "error"; message: string }
  | { kind: "decision_error"; message: string };

export const ManageNoticeView: FC<{
  ctx: ViewCtx;
  notice: ManageNotice;
}> = ({ ctx, notice }) => {
  const { m } = ctx;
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
        <CopyButton ctx={ctx} target="issued-token" />
      </div>
    </div>
  );
};
