import type { FC } from "hono/jsx";
import type { TokenRequest } from "../../../store/requests.js";
import type { ViewCtx } from "./context.js";
import { RequestItem } from "./request-item.js";
import { muted } from "./styles/page.js";
import { list } from "./styles/request.js";

/** Pending requests the owner can approve or deny; decided ones stay visible until they expire. */
export const RequestSection: FC<{
  ctx: ViewCtx;
  requests: TokenRequest[];
}> = ({ ctx, requests }) => {
  const { m } = ctx;
  return (
    <section>
      <h2>{m.requestHeading}</h2>
      <p class={muted}>{m.requestHint}</p>
      {requests.length === 0 ? (
        <p class={muted}>{m.requestEmpty}</p>
      ) : (
        <ul class={list}>
          {requests.map((r) => (
            <RequestItem ctx={ctx} request={r} />
          ))}
        </ul>
      )}
    </section>
  );
};
