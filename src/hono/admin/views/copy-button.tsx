import { raw } from "hono/html";
import type { FC } from "hono/jsx";
import type { AdminMessages } from "../messages.js";
import { button } from "./styles/form.js";

/* Progressive enhancement: the button starts hidden and the script reveals it,
   so without JavaScript the page still works and the token is copied by hand.
   Labels travel as data attributes, so the script holds no user data. */
const script = `(() => {
  const btn = document.currentScript.previousElementSibling;
  const area = document.getElementById(btn.dataset.target);
  btn.hidden = false;
  btn.addEventListener("click", async () => {
    area.select();
    try {
      await navigator.clipboard.writeText(area.value);
      btn.textContent = btn.dataset.done;
    } catch {
      btn.textContent = btn.dataset.fail;
    }
  });
})();`;

/** Copies the value of the textarea with id `target`. */
export const CopyButton: FC<{ m: AdminMessages; target: string }> = ({
  m,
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
