import type { TokenRequestStatus } from "../../store/requests.js";

export type Row = {
  id: string;
  poll_hash: string;
  name: string;
  days: number;
  grants: string;
  status: TokenRequestStatus;
  created_at: number;
  expires_at: number;
  approved_grants: string | null;
  approved_days: number | null;
  approved_token: string | null;
  client_ip: string | null;
  user_agent: string | null;
};
