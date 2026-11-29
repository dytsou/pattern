import type { FC } from "hono/jsx";
import type { TokenRecord } from "../../../store/types.js";
import type { AdminMessages } from "../messages.js";
import { formatGrants, formatTime } from "./format.js";
import { RevokeControl } from "./revoke-control.js";
import { muted } from "./styles/page.js";
import { active, grants, revoked } from "./styles/table.js";

export const TokenRow: FC<{
  m: AdminMessages;
  base: string;
  token: TokenRecord;
  self: boolean;
}> = ({ m, base, token, self }) => (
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
    <td>
      {!token.revokedAt && <RevokeControl m={m} base={base} token={token} />}
    </td>
  </tr>
);
