import { cx } from "hono/css";
import type { FC } from "hono/jsx";
import type { AdminMessages } from "../messages.js";
import { button, daysInput, field, inlineForm, input } from "./styles/form.js";

/** Posts to the management page, which re-renders with the new token. */
export const IssueForm: FC<{
  m: AdminMessages;
  base: string;
  defaultDays: number;
}> = ({ m, base, defaultDays }) => (
  <form class={inlineForm} method="post" action={`${base}/manage/`}>
    <label class={field}>
      {m.issueName}
      <input
        class={input}
        name="name"
        required
        placeholder={m.issueNamePlaceholder}
        autocomplete="off"
      />
    </label>
    <label class={field}>
      {m.issueDays}
      <input
        class={cx(input, daysInput)}
        name="days"
        type="number"
        min="0.05"
        step="any"
        value={String(defaultDays)}
      />
    </label>
    <button class={button} type="submit">
      {m.issueSubmit}
    </button>
  </form>
);
