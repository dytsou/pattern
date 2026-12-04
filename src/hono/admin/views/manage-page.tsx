import type { FC } from "hono/jsx";
import type { TokenRequest } from "../../../store/requests.js";
import type { TokenRecord } from "../../../store/types.js";
import type { AdminMessages } from "../messages.js";
import { IssueForm } from "./issue-form.js";
import { Layout } from "./layout.js";
import { ManageNoticeView, type ManageNotice } from "./manage-notice.js";
import { RequestSection } from "./request-section.js";
import { pageHeader, wide } from "./styles/page.js";
import { TokenTable } from "./token-table.js";

export const ManagePage: FC<{
  m: AdminMessages;
  base: string;
  defaultDays: number;
  tokens: TokenRecord[];
  /** Pending and recent token requests. Omitted when token requests are not enabled. */
  requests?: TokenRequest[];
  self?: string;
  notice?: ManageNotice;
}> = ({ m, base, defaultDays, tokens, requests, self, notice }) => {
  const decisionNotice = notice?.kind === "decision_error" ? notice : undefined;
  const issueNotice =
    notice && decisionNotice === undefined ? notice : undefined;
  return (
    <Layout m={m} title={m.manageTitle}>
      <main class={wide}>
        <header class={pageHeader}>
          <h1>{m.manageTitle}</h1>
          <a href={`${base}/`}>{m.back}</a>
        </header>
        <section>
          <h2>{m.issueHeading}</h2>
          <IssueForm m={m} base={base} defaultDays={defaultDays} />
          {issueNotice && <ManageNoticeView m={m} notice={issueNotice} />}
        </section>
        {requests && (
          <div>
            <RequestSection m={m} base={base} requests={requests} />
            {decisionNotice && (
              <ManageNoticeView m={m} notice={decisionNotice} />
            )}
          </div>
        )}
        <section>
          <h2>{m.listHeading}</h2>
          <TokenTable m={m} base={base} tokens={tokens} self={self} />
        </section>
      </main>
    </Layout>
  );
};
