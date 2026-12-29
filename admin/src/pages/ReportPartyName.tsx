import { ReportParty } from "../lib/report";
import { USER_TYPE_LABELS } from "../lib/users";

export function ReportPartyName({ party }: { party: ReportParty }) {
  return (
    <>
      {USER_TYPE_LABELS[party.type]} {party.name ?? "(이름 없음)"}
      {party.nickname && ` (${party.nickname})`}
      {!party.active && " · 탈퇴"} / {party.affiliation}
    </>
  );
}
