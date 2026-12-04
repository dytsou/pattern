import type { DenyReason } from "../../types.js";

export type AdminLocale = "en" | "zh-Hant";

export interface AdminMessages {
  lang: string;
  loginTitle: string;
  loginHeading: string;
  loginLabel: string;
  loginSubmit: string;
  loginFailed: string;
  forbiddenTitle: string;
  forbiddenBody: string;
  back: string;
  manageTitle: string;
  issueHeading: string;
  issueName: string;
  issueNamePlaceholder: string;
  issueDays: string;
  issueSubmit: string;
  issueFailed: string;
  nameRequired: string;
  issuedOnce: string;
  copy: string;
  copied: string;
  copyFailed: string;
  listHeading: string;
  empty: string;
  colName: string;
  colKind: string;
  colGrants: string;
  colExpires: string;
  colStatus: string;
  unnamed: string;
  you: string;
  kindOwner: string;
  kindMember: string;
  active: string;
  revokedAt: string;
  revoke: string;
  revokeConfirm: string;
  revokeConfirmOwner: string;
  requestHeading: string;
  requestHint: string;
  requestEmpty: string;
  requestFrom: string;
  requestUnknownSource: string;
  requestGrants: string;
  requestDays: string;
  requestApprove: string;
  requestDeny: string;
  requestStatusApproved: string;
  requestStatusDenied: string;
  decideFailed: string;
  requestErrors: Readonly<Partial<Record<string, string>>>;
  reasons: Readonly<Partial<Record<DenyReason, string>>>;
}

export const adminMessages: Record<AdminLocale, AdminMessages> = {
  en: {
    lang: "en",
    loginTitle: "Sign in",
    loginHeading: "Admin",
    loginLabel: "Personal access token",
    loginSubmit: "Sign in",
    loginFailed: "Sign-in failed.",
    forbiddenTitle: "Not allowed",
    forbiddenBody: "This token cannot open this page.",
    back: "Back",
    manageTitle: "Tokens",
    issueHeading: "Issue a token",
    issueName: "Name",
    issueNamePlaceholder: "e.g. Assistant A",
    issueDays: "Valid for (days)",
    issueSubmit: "Issue",
    issueFailed: "Issue failed: ",
    nameRequired: "Enter a name.",
    issuedOnce: "New token (shown once, copy it now)",
    copy: "Copy",
    copied: "Copied",
    copyFailed: "Select and copy manually",
    listHeading: "All tokens",
    empty: "No tokens",
    colName: "Name",
    colKind: "Kind",
    colGrants: "Grants",
    colExpires: "Expires",
    colStatus: "Status",
    unnamed: "(unnamed)",
    you: " (you)",
    kindOwner: "Owner",
    kindMember: "Member",
    active: "Active",
    revokedAt: "Revoked ",
    revoke: "Revoke",
    revokeConfirm: "Confirm revoke",
    revokeConfirmOwner: "Revoke with the tokens it issued",
    requestHeading: "Token requests",
    requestHint:
      "Anyone can ask for a token. Approve it here; the requester picks it up by polling, once.",
    requestEmpty: "No open requests",
    requestFrom: "From",
    requestUnknownSource: "unknown address",
    requestGrants: "Grants (one per line: METHOD /path)",
    requestDays: "Valid for (days)",
    requestApprove: "Approve",
    requestDeny: "Deny",
    requestStatusApproved: "Approved, waiting to be claimed",
    requestStatusDenied: "Denied",
    decideFailed: "Decision failed: ",
    requestErrors: {
      not_found: "This request does not exist or has expired.",
      already_decided: "This request was already decided.",
      invalid_grants: "Each grant must be a line like `GET /path`.",
      exceeds_member_grants: "Grants cannot exceed the member grants.",
      revoked:
        "The owner token that would issue this has been revoked. Approve again from a valid owner.",
    },
    reasons: {
      missing_token: "Paste a token.",
      invalid_token: "The token is invalid.",
      expired: "The token has expired.",
      revoked: "The token was revoked or is not registered.",
      method_not_allowed: "This token has no access here.",
      path_not_allowed: "This token has no access here.",
    },
  },
  "zh-Hant": {
    lang: "zh-Hant",
    loginTitle: "登入",
    loginHeading: "管理頁面",
    loginLabel: "PAT（personal access token）",
    loginSubmit: "登入",
    loginFailed: "登入失敗。",
    forbiddenTitle: "沒有權限",
    forbiddenBody: "這個 token 沒有權限開啟這一頁。",
    back: "返回",
    manageTitle: "Token 管理",
    issueHeading: "簽發 token",
    issueName: "名稱",
    issueNamePlaceholder: "例如：助教 A",
    issueDays: "有效天數",
    issueSubmit: "簽發",
    issueFailed: "簽發失敗：",
    nameRequired: "請填名稱。",
    issuedOnce: "新 token（只顯示這一次，請現在複製）",
    copy: "複製",
    copied: "已複製",
    copyFailed: "請手動選取複製",
    listHeading: "所有 token",
    empty: "沒有 token",
    colName: "名稱",
    colKind: "種類",
    colGrants: "權限",
    colExpires: "到期",
    colStatus: "狀態",
    unnamed: "（未命名）",
    you: "（你）",
    kindOwner: "Owner",
    kindMember: "成員",
    active: "有效",
    revokedAt: "已撤銷 ",
    revoke: "撤銷",
    revokeConfirm: "確定撤銷",
    revokeConfirmOwner: "撤銷（連同它簽出的 token）",
    requestHeading: "Token 申請",
    requestHint:
      "任何人都可以申請 token。在這裡同意後，申請端會自己輪詢取得，且只取得一次。",
    requestEmpty: "目前沒有待審申請",
    requestFrom: "來源",
    requestUnknownSource: "未知位址",
    requestGrants: "權限（每行一筆，格式 METHOD /path）",
    requestDays: "有效天數",
    requestApprove: "同意",
    requestDeny: "拒絕",
    requestStatusApproved: "已同意，等待申請端取回",
    requestStatusDenied: "已拒絕",
    decideFailed: "審核失敗：",
    requestErrors: {
      not_found: "這筆申請不存在或已過期。",
      already_decided: "這筆申請已經審核過。",
      invalid_grants: "權限格式錯誤，每行應為 `GET /path`。",
      exceeds_member_grants: "權限不能超過成員權限。",
      revoked: "簽發這筆 token 的 owner 已被撤銷，請用有效的 owner 重新同意。",
    },
    reasons: {
      missing_token: "請貼上 token。",
      invalid_token: "Token 無效。",
      expired: "Token 已過期。",
      revoked: "Token 已撤銷，或不在名單裡。",
      method_not_allowed: "這個 token 沒有這裡的權限。",
      path_not_allowed: "這個 token 沒有這裡的權限。",
    },
  },
};
