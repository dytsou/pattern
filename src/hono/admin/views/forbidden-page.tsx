import type { FC } from "hono/jsx";
import type { AdminMessages } from "../messages.js";
import { Layout } from "./layout.js";
import { narrow } from "./styles/page.js";

export const ForbiddenPage: FC<{ m: AdminMessages; base: string }> = ({
  m,
  base,
}) => (
  <Layout m={m} title={m.forbiddenTitle}>
    <main class={narrow}>
      <h1>{m.forbiddenTitle}</h1>
      <p>{m.forbiddenBody}</p>
      <p>
        <a href={`${base}/`}>{m.back}</a>
      </p>
    </main>
  </Layout>
);
