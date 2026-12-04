import { cx } from "hono/css";
import type { FC } from "hono/jsx";
import type { TokenRequest } from "../../../store/requests.js";
import type { AdminMessages } from "../messages.js";
import { formatGrants } from "./format.js";
import { button, daysInput, field, input, tokenArea } from "./styles/form.js";
import { controls, grantArea } from "./styles/request.js";

/** Approve (with editable grants and days) and deny forms for a pending request. */
export const RequestDecide: FC<{
  m: AdminMessages;
  base: string;
  request: TokenRequest;
}> = ({ m, base, request: r }) => (
  <>
    <form
      method="post"
      action={`${base}/manage/requests/${r.id}/approve`}
      class={controls}
    >
      <label class={cx(field, grantArea)}>
        {m.requestGrants}
        <textarea class={tokenArea} name="grants" required>
          {formatGrants(r.grants)}
        </textarea>
      </label>
      <label class={field}>
        {m.requestDays}
        <input
          class={cx(input, daysInput)}
          name="days"
          type="number"
          step="any"
          value={String(r.days)}
          required
        />
      </label>
      <button class={button} type="submit">
        {m.requestApprove}
      </button>
    </form>
    <form method="post" action={`${base}/manage/requests/${r.id}/deny`}>
      <button class={button} type="submit">
        {m.requestDeny}
      </button>
    </form>
  </>
);
