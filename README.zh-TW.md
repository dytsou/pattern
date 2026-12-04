# pattern（繁體中文概覽）

Cloudflare Workers 用的 PAT 授權函式庫：**路徑 × HTTP 方法** allowlist、階層式簽發、精確 `jti` 撤銷（可選 epoch 全量世代）。

## 安裝

```bash
pnpm add @dytsou/pattern 
pnpm add hono
```

```ts
import { createPattern, D1TokenStore, MemoryTokenStore } from "@dytsou/pattern";
import { patternMiddleware, createIntrospectHandler } from "@dytsou/pattern/hono";
```

## 核心概念


| 概念              | 說明                                    |
| --------------- | ------------------------------------- |
| **Grant**       | 一組允許的 `(method, path-pattern)`        |
| **Access**      | 只能呼叫 API，不能簽發子 token                  |
| **Delegation**  | 可呼叫 API，並依 `delegatable` 簽發更窄的子 token |
| **Attenuation** | 子 token 不能比父 token 權限更大或活得更久          |
| **Revoke**      | 預設精確 `jti`；cascade 會連子孫一起撤銷           |


路徑：`/docs` 精確、`/docs/*` 單段、`/docs/**` 前綴含子孫。

## 快速開始

見英文 README 的 Hono on Workers 範例。重點：

1. `createPattern({ secret, store, roots })`
2. `patternMiddleware(pattern)` 掛上 Hono
3. 用戶端帶 `Authorization: Bearer <token>`
4. D1：套用 `migrations/0001_init.sql`，使用 `D1TokenStore`

## 撤銷模式

- **預設**：`MemoryTokenStore` / `D1TokenStore` — 精確 jti + cascade（`MemoryTokenStore` 重啟後撤銷會消失，生產環境請用 D1 或 KV）
- **KV**：`KvTokenStore` — 每個 token 一筆紀錄（name、grants、到期、撤銷時間），可 `list()` 逐一管理；`requireRecord: true` 讓沒有紀錄的 token 一律失效。KV 最終一致，撤銷約一分鐘內生效
- **精簡**：`EpochTokenStore` — `revoke` 推進世代，舊 token 全部失效；自行持久化 `store.state`（例如 KV）


## 密鑰、輪替與 audience

`secret` 至少要 32 bytes（UTF-8），否則 `createPattern` 會拋錯。可用 `openssl rand -base64 32` 產生。

輪替時，把新值設為 `secret`、舊值放進 `previousSecrets` 再部署。新 token 用 `secret` 簽發，兩把 key 都能驗證。不再需要舊 token 時，把舊值移除即可。

```ts
const pattern = await createPattern({
  secret: env.PATTERN_SECRET,
  previousSecrets: [env.PATTERN_SECRET_OLD],
  store,
});
```

`audience` 會在實例簽發的每個 token 上寫入 `aud`，子 token 會繼承它。設定了 `audience` 的實例會拒絕 `aud` 不同的 token，所以同一把 secret 下，為 A 應用簽發的 token 在 B 應用無法使用。根 token 預設有效一年。

## 管理頁面（`patternAdmin`）

`patternAdmin()` 是現成的 Hono sub-app：貼 token 登入（HttpOnly cookie）、用 secret 建立 owner、管理頁簽發／列出／撤銷成員 token，並替 `basePath` 底下其他路徑做權限檢查，通過後交給 `fallback`。

```ts
app.route("/", patternAdmin<Env>({
  basePath: "/admin",
  locale: "zh-Hant",
  secret: (c) => c.env.PATTERN_SECRET,
  store: (c) => new KvTokenStore(c.env.TOKENS, { requireRecord: true }),
  fallback: (c) => c.env.ASSETS.fetch(c.req.raw),
}));
```

`GET <base>/session` 回報目前的 token 能否開啟 `<base>`（以及 `canManage`），讓 `<base>` 以外的頁面不必讀 HttpOnly cookie 也能判斷要不要顯示管理連結。

預設權限：owner 是 `<base>/**` 的 `GET`／`POST`（90 天），成員只有 `GET <base>`（30 天，不超過 owner）。可用 `owner: { grants, days }`、`member: { grants, days }` 覆寫。第一個 owner 用 CLI 建立：`npx pattern-admin bootstrap <網址> --env-file .prod.vars`。

owner 與成員 token 是角色 token：token 只簽角色名稱（`owner`／`member`），權限每次請求時才從上述設定查出。所以改了 `owner.grants` 或 `member.grants` 重新部署後，已簽發的 token 會直接套用新權限，不必重新 bootstrap 或簽發。1.2.0 之前簽發的 token 權限仍寫在 token 裡，要改用角色的話，先設 `bootstrap: "always"`，重新 bootstrap 一次 owner，完成後再改回預設。

一般用法也能用角色：`createPattern({ secret, roles: { speaker: { grants } } })`，再以 `mintRoot({ role })`、`issue({ parent, role, expiresAt })` 簽發。角色子 token 不能同時傳 `grants` 或 `delegatable`，否則會拋錯。超出權限或角色不存在時都回 `role_denied`，不附 `diff`。子角色只在簽發時與父角色比對一次，所以改父角色時，子角色要一起改。子角色的到期或深度失敗也回 `role_denied`。

管理頁的 owner 與成員 token 也是角色 token。若要在 `patternAdmin` 以外驗證它們（例如同一組 secret 與 store 的應用 API），要傳入 `roles: adminRoles({ basePath, owner, member })`（從 `@dytsou/pattern/hono` 匯入），且 `owner`、`member` 要和 `patternAdmin` 相同。沒有傳入時會回 `invalid_token`。

### Token 申請

管理者仍可在管理頁直接簽發成員 token。設定 `requests` 後，申請端也能自己申請，token 不必複製貼上就能拿到：

```ts
patternAdmin<Env>({
  basePath: "/admin",
  secret: (c) => c.env.PATTERN_SECRET,
  store: (c) => new KvTokenStore(c.env.TOKENS, { requireRecord: true }),
  requests: (c) => new KvRequestStore(c.env.TOKENS),
});
```

1. 申請端送出申請，不需要 token。`grants` 可省略，預設為成員權限，且不能超過成員權限。
2. 管理者在管理頁同意或拒絕。同意時可以改權限與天數，但權限仍不能超過成員權限。
3. 申請端用回傳的 `pollSecret`（Bearer）輪詢，直到申請有結果。token 只回傳一次，之後同一筆申請回 `404`。等待中的申請 30 分鐘後過期，同意後要在 10 分鐘內取回。

- **同意後的 token 是同意者簽出的子 token。** 不會比同意者的 token 活得更久，撤銷同意者時它也會一起被撤銷。權限是簽進 token 的，不跟著 `member` 設定變動，驗證時也不需要 admin roles。
- **未取回前，token 加密後暫存在 KV。** 使用 AES-GCM，金鑰由 `secret` 衍生並綁定申請 ID，只讀取儲存資料無法得到可用的 token。升級前已同意的申請需要重新申請。
- **沒被取回的 token 會留在 token 清單中**，直到到期。申請端沒回來的話，可以在清單中撤銷。
- **待審最多 50 筆，每個來源最多 5 筆**（來源位址來自 `clientIp`，取得不到時只套用總上限）。超過來源上限時淘汰該來源最舊的申請，超過總上限時淘汰全站最舊的待審申請。owner 在頁面上可看到來源位址與 User-Agent。請用 `guard` 對 `POST /token-requests` 做 rate limit 或 Turnstile 檢查，單靠每來源上限擋不住大量位址的洪水。
- **審核是後寫者勝。** KV 沒有 compare-and-set，兩位 owner 同時審同一筆時，兩次都可能成功。
- **兩次同時輪詢** 可能拿到同一個 token，不會拿到兩個不同的。
- `KvRequestStore` 需要有 `delete` 的 KV namespace，例如 Workers 的 `KVNamespace`。

沒有設定 `requests` 時，不會有申請路由與申請區塊。

## 屬性測試語料

```ts
import { runPropertyCorpus } from "@dytsou/pattern/properties";
await runPropertyCorpus();
```

## 範例與 Agent Skill

- Workers：`examples/hono-worker`
- Node / Bun / Deno 煙測：`examples/runtimes/smoke.ts`
- Agent Skill：`.agents/skills/pattern/`（詳見 `AGENTS.md`）

## 授權

見 [LICENSE](LICENSE)。