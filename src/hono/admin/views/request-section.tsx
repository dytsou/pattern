import { css, cx } from "hono/css";
import type { FC } from "hono/jsx";
import type { TokenRequest } from "../../../store/requests.js";
import type { AdminMessages } from "../messages.js";
import { formatTime } from "./format.js";
import { button, daysInput, field, input, tokenArea } from "./styles/form.js";
import { muted } from "./styles/page.js";
import { grants } from "./styles/table.js";

const list = css`
  display: grid;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
`;

const item = css`
  display: grid;
  gap: 10px;
  padding: 12px 0;
  border-bottom: 1px solid var(--line);
`;

const controls = css`
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: end;
`;

const grantArea = css`
  min-width: 16rem;
  flex: 1 1 16rem;
`;

/** Pending requests the owner can approve or deny; decided ones stay visible until they expire. */
export const RequestSection: FC<{
  m: AdminMessages;
  base: string;
  requests: TokenRequest[];
}> = ({ m, base, requests }) => (
  <section>
    <h2>{m.requestHeading}</h2>
    <p class={muted}>{m.requestHint}</p>
    {requests.length === 0 ? (
      <p class={muted}>{m.requestEmpty}</p>
    ) : (
      <ul class={list}>
        {requests.map((r) => (
          <li class={item}>
            <div>
              <strong>{r.name}</strong>
              <span class={muted}>
                {" "}
                · {m.colExpires} {formatTime(r.expiresAt, m.lang)}
              </span>
              <p class={muted}>
                {m.requestFrom}: {r.clientIp ?? m.requestUnknownSource}
                {r.userAgent ? ` · ${r.userAgent}` : ""}
              </p>
            </div>
            {r.status === "pending" ? (
              <>
                <form
                  method="post"
                  action={`${base}/manage/requests/${r.id}/approve`}
                  class={controls}
                >
                  <label class={cx(field, grantArea)}>
                    {m.requestGrants}
                    <textarea class={tokenArea} name="grants" required>
                      {r.grants.map((g) => `${g.method} ${g.path}`).join("\n")}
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
                <form
                  method="post"
                  action={`${base}/manage/requests/${r.id}/deny`}
                >
                  <button class={button} type="submit">
                    {m.requestDeny}
                  </button>
                </form>
              </>
            ) : (
              <>
                <p class={grants}>
                  {/* Approved rows show what the token actually carries, not what was asked. */}
                  {(r.status === "approved"
                    ? (r.approvedGrants ?? r.grants)
                    : r.grants
                  )
                    .map((g) => `${g.method} ${g.path}`)
                    .join("\n")}
                </p>
                <p class={muted}>
                  {r.status === "approved"
                    ? m.requestStatusApproved
                    : m.requestStatusDenied}
                </p>
              </>
            )}
          </li>
        ))}
      </ul>
    )}
  </section>
);
