import type { FC } from "hono/jsx";
import type { TokenRequest } from "../../../store/requests.js";
import type { ViewCtx } from "./context.js";
import { formatGrants, formatTime } from "./format.js";
import { RequestDecide } from "./request-decide.js";
import { item } from "./styles/request.js";
import { muted } from "./styles/page.js";
import { grants } from "./styles/table.js";

/** One request: who asked and when it expires, then either the decision forms or the outcome. */
export const RequestItem: FC<{
  ctx: ViewCtx;
  request: TokenRequest;
}> = ({ ctx, request: r }) => {
  const { m } = ctx;
  return (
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
        <RequestDecide ctx={ctx} request={r} />
      ) : (
        <>
          {/* Approved rows show what the token actually carries, not what was asked. */}
          <p class={grants}>
            {formatGrants(
              r.status === "approved"
                ? (r.approvedGrants ?? r.grants)
                : r.grants,
            )}
          </p>
          <p class={muted}>
            {r.status === "approved"
              ? m.requestStatusApproved
              : m.requestStatusDenied}
          </p>
        </>
      )}
    </li>
  );
};
