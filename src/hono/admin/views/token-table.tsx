import type { FC } from "hono/jsx";
import type { TokenRecord } from "../../../store/types.js";
import type { ViewCtx } from "./context.js";
import { muted } from "./styles/page.js";
import { scroller, table } from "./styles/table.js";
import { TokenRow } from "./token-row.js";

export const TokenTable: FC<{
  ctx: ViewCtx;
  tokens: TokenRecord[];
  self?: string;
}> = ({ ctx, tokens, self }) => {
  const { m } = ctx;
  return (
    <div class={scroller}>
      <table class={table}>
        <thead>
          <tr>
            <th>{m.colName}</th>
            <th>{m.colKind}</th>
            <th>{m.colGrants}</th>
            <th>{m.colExpires}</th>
            <th>{m.colStatus}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {tokens.length === 0 ? (
            <tr>
              <td colspan={6} class={muted}>
                {m.empty}
              </td>
            </tr>
          ) : (
            tokens.map((token) => (
              <TokenRow ctx={ctx} token={token} self={token.jti === self} />
            ))
          )}
        </tbody>
      </table>
    </div>
  );
};
