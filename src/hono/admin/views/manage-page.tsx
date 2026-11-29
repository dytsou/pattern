import type { FC } from "hono/jsx";
import type { TokenRecord } from "../../../store/types.js";
import type { AdminMessages } from "../messages.js";
import { IssueForm } from "./issue-form.js";
import { IssueNotice, type ManageNotice } from "./issue-notice.js";
import { Layout } from "./layout.js";
import { pageHeader, wide } from "./styles/page.js";
import { TokenTable } from "./token-table.js";

export const ManagePage: FC<{
  m: AdminMessages;
  base: string;
  defaultDays: number;
  tokens: TokenRecord[];
  self?: string;
  notice?: ManageNotice;
}> = ({ m, base, defaultDays, tokens, self, notice }) => (
  <Layout m={m} title={m.manageTitle}>
    <main class={wide}>
      <header class={pageHeader}>
        <h1>{m.manageTitle}</h1>
        <a href={`${base}/`}>{m.back}</a>
      </header>
      <section>
        <h2>{m.issueHeading}</h2>
        <IssueForm m={m} base={base} defaultDays={defaultDays} />
        {notice && <IssueNotice m={m} notice={notice} />}
      </section>
      <section>
        <h2>{m.listHeading}</h2>
        <TokenTable m={m} base={base} tokens={tokens} self={self} />
      </section>
    </main>
  </Layout>
);
