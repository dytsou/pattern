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

- **預設**：`MemoryTokenStore` / `D1TokenStore` — 精確 jti + cascade
- **KV**：`KvTokenStore` — 每個 token 一筆紀錄（name、grants、到期、撤銷時間），可 `list()` 逐一管理；`requireRecord: true` 讓沒有紀錄的 token 一律失效。KV 最終一致，撤銷約一分鐘內生效
- **精簡**：`EpochTokenStore` — `revoke` 推進世代，舊 token 全部失效；自行持久化 `store.state`（例如 KV）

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

預設權限：owner 是 `<base>/**` 的 `GET`／`POST`（365 天），成員只有 `GET <base>`（30 天，不超過 owner）。可用 `owner: { grants, days }`、`member: { grants, days }` 覆寫。第一個 owner 用 CLI 建立：`npx pattern-admin bootstrap <網址> --env-file .prod.vars`。

owner 與成員 token 是角色 token：token 只簽角色名稱（`owner`／`member`），權限每次請求時才從上述設定查出。所以改了 `owner.grants` 或 `member.grants` 重新部署後，已簽發的 token 會直接套用新權限，不必重新 bootstrap 或簽發。1.2.0 之前簽發的 token 權限仍寫在 token 裡，要改用角色的話，重新 bootstrap 一次 owner 即可。

一般用法也能用角色：`createPattern({ secret, roles: { speaker: { grants } } })`，再以 `mintRoot({ role })`、`issue({ parent, role, expiresAt })` 簽發。角色子 token 不能同時傳 `grants` 或 `delegatable`，否則會拋錯。超出權限或角色不存在時都回 `role_denied`，不附 `diff`。子角色只在簽發時與父角色比對一次，所以改父角色時，子角色要一起改。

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