import type { FC } from "hono/jsx";
import type { TokenRequest } from "../../../store/requests.js";
import type { TokenRecord } from "../../../store/types.js";
import type { ViewCtx } from "./context.js";
import { IssueForm } from "./issue-form.js";
import { Layout } from "./layout.js";
import { ManageNoticeView, type ManageNotice } from "./manage-notice.js";
import { RequestSection } from "./request-section.js";
import { pageHeader, wide } from "./styles/page.js";
import { TokenTable } from "./token-table.js";
import { useManageNotices } from "./manage-page/useManageNotices.js";
export { useManageNotices } from "./manage-page/useManageNotices.js";

export const ManagePage: FC<{
  ctx: ViewCtx;
  defaultDays: number;
  tokens: TokenRecord[];
  /** Pending and recent token requests. Omitted when token requests are not enabled. */
  requests?: TokenRequest[];
  self?: string;
  notice?: ManageNotice;
}> = ({ ctx, defaultDays, tokens, requests, self, notice }) => {
  const { m, base } = ctx;
  const { issueNotice, decisionNotice } = useManageNotices(notice);
  return (
    <Layout m={m} title={m.manageTitle}>
      <main class={wide}>
        <header class={pageHeader}>
          <h1>{m.manageTitle}</h1>
          <a href={`${base}/`}>{m.back}</a>
        </header>
        <section>
          <h2>{m.issueHeading}</h2>
          <IssueForm ctx={ctx} defaultDays={defaultDays} />
          {issueNotice && <ManageNoticeView ctx={ctx} notice={issueNotice} />}
        </section>
        {requests && (
          <div>
            <RequestSection ctx={ctx} requests={requests} />
            {decisionNotice && (
              <ManageNoticeView ctx={ctx} notice={decisionNotice} />
            )}
          </div>
        )}
        <section>
          <h2>{m.listHeading}</h2>
          <TokenTable ctx={ctx} tokens={tokens} self={self} />
        </section>
      </main>
    </Layout>
  );
};
