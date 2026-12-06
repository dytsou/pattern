import { raw } from "hono/html";
import type { FC } from "hono/jsx";
import type { ViewCtx } from "./context.js";
import { button } from "./styles/form.js";
import { script } from "./copy-button/helpers.js";

/** Copies the value of the textarea with id `target`. */
export const CopyButton: FC<{ ctx: ViewCtx; target: string }> = ({
  ctx: { m },
  target,
}) => (
  <>
    <button
      class={button}
      type="button"
      hidden
      data-target={target}
      data-done={m.copied}
      data-fail={m.copyFailed}
    >
      {m.copy}
    </button>
    <script>{raw(script)}</script>
  </>
);
