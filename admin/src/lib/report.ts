import { UserType } from "./users";

export const REPORT_BASE_PATH = "/api/manager/v1/coffee-chat/report";
export const REPORT_MEMO_MAX_LENGTH = 500;

export const REPORT_STATUS_LABELS = {
  pending: "접수",
  resolved: "처리완료",
  dismissed: "기각",
};

export type ReportStatus = keyof typeof REPORT_STATUS_LABELS;

export type ReportParty = {
  user_pk: string;
  type: UserType;
  name: string | null;
  nickname: string | null;
  affiliation: string;
  active: boolean;
};

export type Report = {
  pk: string;
  status: ReportStatus;
  reason: { code: string; label: string };
  reporter: ReportParty;
  reported: ReportParty;
  created_at: string;
};

export type ReportDetail = Report & {
  detail: string | null;
  memo: string | null;
  updated_at: string;
  request: {
    pk: string;
    message: string | null;
    created_at: string;
    contact_shared_at: string | null;
  };
};
