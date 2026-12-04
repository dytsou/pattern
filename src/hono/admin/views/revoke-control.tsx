import type { FC } from "hono/jsx";
import type { TokenRecord } from "../../../store/types.js";
import type { ViewCtx } from "./context.js";
import { button } from "./styles/form.js";
import { disclosure } from "./styles/revoke.js";

/** Revoke without script: open the disclosure, then confirm with a form post. */
export const RevokeControl: FC<{
  ctx: ViewCtx;
  token: TokenRecord;
}> = ({ ctx: { m, base }, token }) => (
  <details class={disclosure}>
    <summary>{m.revoke}</summary>
    <form method="post" action={`${base}/manage/revoke`}>
      <input type="hidden" name="jti" value={token.jti} />
      <button class={button} type="submit">
        {token.kind === "delegation" ? m.revokeConfirmOwner : m.revokeConfirm}
      </button>
    </form>
  </details>
);
