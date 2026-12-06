import type { IssueResult } from "../types.js";

export type IssueFail = Extract<IssueResult, { ok: false }>;
