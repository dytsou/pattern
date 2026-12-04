import type { FC } from "hono/jsx";
import type { DenyReason } from "../../../types.js";
import type { ViewCtx } from "./context.js";
import { Layout } from "./layout.js";
import { button, tokenArea } from "./styles/form.js";
import { error } from "./styles/notice.js";
import { narrow } from "./styles/page.js";

export const LoginPage: FC<{
  ctx: ViewCtx;
  heading: string;
  reason?: DenyReason;
}> = ({ ctx: { m, base }, heading, reason }) => (
  <Layout m={m} title={m.loginTitle}>
    <form class={narrow} method="post" action={`${base}/login`}>
      <h1>{heading}</h1>
      <label for="token">{m.loginLabel}</label>
      <textarea
        id="token"
        class={tokenArea}
        name="token"
        required
        autofocus
        spellcheck={false}
        autocomplete="off"
      />
      {reason && (
        <p class={error} role="alert">
          {m.reasons[reason] ?? m.loginFailed}
        </p>
      )}
      <button class={button} type="submit">
        {m.loginSubmit}
      </button>
    </form>
  </Layout>
);
