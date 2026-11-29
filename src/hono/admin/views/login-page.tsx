import type { FC } from "hono/jsx";
import type { AdminMessages } from "../messages.js";
import { Layout } from "./layout.js";
import { button, tokenArea } from "./styles/form.js";
import { error } from "./styles/notice.js";
import { narrow } from "./styles/page.js";

export const LoginPage: FC<{
  m: AdminMessages;
  base: string;
  heading: string;
  reason?: string;
}> = ({ m, base, heading, reason }) => (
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
