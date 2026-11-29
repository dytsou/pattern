import type { FC } from "hono/jsx";
import type { TokenRecord } from "../../../store/types.js";
import type { AdminMessages } from "../messages.js";
import { muted } from "./styles/page.js";
import { scroller, table } from "./styles/table.js";
import { TokenRow } from "./token-row.js";

export const TokenTable: FC<{
  m: AdminMessages;
  base: string;
  tokens: TokenRecord[];
  self?: string;
}> = ({ m, base, tokens, self }) => (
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
            <TokenRow
              m={m}
              base={base}
              token={token}
              self={token.jti === self}
            />
          ))
        )}
      </tbody>
    </table>
  </div>
);
