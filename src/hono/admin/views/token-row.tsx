import type { FC } from "hono/jsx";
import type { TokenRecord } from "../../../store/types.js";
import type { ViewCtx } from "./context.js";
import { formatGrants, formatTime } from "./format.js";
import { RevokeControl } from "./revoke-control.js";
import { muted } from "./styles/page.js";
import { active, grants, revoked } from "./styles/table.js";

export const TokenRow: FC<{
  ctx: ViewCtx;
  token: TokenRecord;
  self: boolean;
}> = ({ ctx, token, self }) => {
  const { m } = ctx;
  return (
    <tr>
      <td>
        {token.name || m.unnamed}
        {self && m.you}
        <br />
        <code class={muted}>{token.jti}</code>
      </td>
      <td>{token.kind === "delegation" ? m.kindOwner : m.kindMember}</td>
      <td class={grants}>{formatGrants(token.grants)}</td>
      <td>{token.expiresAt ? formatTime(token.expiresAt, m.lang) : "—"}</td>
      {token.revokedAt ? (
        <td class={revoked}>
          {m.revokedAt + formatTime(token.revokedAt, m.lang)}
        </td>
      ) : (
        <td class={active}>{m.active}</td>
      )}
      <td>{!token.revokedAt && <RevokeControl ctx={ctx} token={token} />}</td>
    </tr>
  );
};
