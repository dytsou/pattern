import type { FC } from "hono/jsx";
import type { ViewCtx } from "./context.js";
import { CopyButton } from "./copy-button.js";
import { tokenArea } from "./styles/form.js";
import { copyRow, error, issued } from "./styles/notice.js";
import type { ManageNotice } from "./manage-notice/types.js";
import { useManageNoticeView } from "./manage-notice/useManageNoticeView.js";
export type { ManageNotice } from "./manage-notice/types.js";
export type { NoticeView } from "./manage-notice/types.js";
export { useManageNoticeView } from "./manage-notice/useManageNoticeView.js";

export const ManageNoticeView: FC<{
  ctx: ViewCtx;
  notice: ManageNotice;
}> = ({ ctx, notice }) => {
  const { m } = ctx;
  const view = useManageNoticeView(notice, m);
  return (
    <>
      {view.kind === "failed" && (
        <p class={error} role="alert">
          {view.title}
          {view.message}
        </p>
      )}
      {view.kind === "issued" && (
        <div class={issued} role="status">
          <strong>
            {view.label} · {view.name}
          </strong>
          <textarea
            id="issued-token"
            class={tokenArea}
            readonly
            aria-label={view.label}
          >
            {view.token}
          </textarea>
          <div class={copyRow}>
            <CopyButton ctx={ctx} target="issued-token" />
          </div>
        </div>
      )}
    </>
  );
};
