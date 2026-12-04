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

完整說明（路由、角色、選項、token 申請、CSRF）見 [docs/admin-area.zh-TW.md](docs/admin-area.zh-TW.md)。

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