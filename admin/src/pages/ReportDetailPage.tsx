import { FormEvent, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { errorMessage, formatDateTime } from "../lib/coffee-chat";
import {
  REPORT_BASE_PATH,
  REPORT_MEMO_MAX_LENGTH,
  REPORT_STATUS_LABELS,
  ReportDetail,
  ReportParty,
  ReportStatus,
} from "../lib/report";
import { ReportPartyName } from "./ReportPartyName";

export function ReportDetailPage() {
  const { pk } = useParams();
  // 다른 신고로 이동하면 입력 중인 값이 남지 않도록 key로 상태를 초기화
  return <ReportDetailView key={pk} pk={pk ?? ""} />;
}

function ReportDetailView({ pk }: { pk: string }) {
  const [report, setReport] = useState<ReportDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    api
      .get<ReportDetail>(`${REPORT_BASE_PATH}/${pk}`)
      .then((detail) => {
        if (!stale) setReport(detail);
      })
      .catch((err: unknown) => {
        if (!stale) setError(errorMessage(err, "신고를 불러오지 못했습니다."));
      });
    return () => {
      stale = true;
    };
  }, [pk]);

  return (
    <>
      <div className="page-header">
        <h2>신고 상세</h2>
      </div>
      <p>
        <Link to="/reports">목록으로</Link>
      </p>

      {error && <p className="error-text">{error}</p>}
      {!report && !error && <p className="placeholder">불러오는 중...</p>}

      {report && (
        <>
          <div className="card">
            <dl className="detail-list">
              <dt>접수 시각</dt>
              <dd>{formatDateTime(report.created_at)}</dd>
              <dt>사유</dt>
              <dd>{report.reason.label}</dd>
              <dt>상세 내용</dt>
              <dd className="pre-wrap">{report.detail ?? "-"}</dd>
              <dt>신고자</dt>
              <dd>
                <Party party={report.reporter} />
              </dd>
              <dt>피신고자</dt>
              <dd>
                <Party party={report.reported} />
              </dd>
              <dt>커피챗 요청</dt>
              <dd>
                <Link to={`/coffee-chats/${report.request.pk}`}>
                  {formatDateTime(report.request.created_at)} 요청
                </Link>
              </dd>
              <dt>요청 메시지</dt>
              <dd className="pre-wrap">{report.request.message ?? "-"}</dd>
              <dt>연락처 공유</dt>
              <dd>{formatDateTime(report.request.contact_shared_at)}</dd>
              <dt>마지막 수정</dt>
              <dd>{formatDateTime(report.updated_at)}</dd>
            </dl>
          </div>

          <section className="detail-section">
            <div className="page-header">
              <h2>처리</h2>
            </div>
            <HandleForm report={report} onSaved={setReport} />
          </section>
        </>
      )}
    </>
  );
}

function Party({ party }: { party: ReportParty }) {
  return (
    <>
      <ReportPartyName party={party} /> ·{" "}
      <Link to={`/users/${party.user_pk}`}>회원 상세</Link> ·{" "}
      <Link to={`/reports?reported_user_pk=${party.user_pk}`}>
        이 사람이 받은 신고
      </Link>
    </>
  );
}

function HandleForm({
  report,
  onSaved,
}: {
  report: ReportDetail;
  onSaved: (report: ReportDetail) => void;
}) {
  const [status, setStatus] = useState<ReportStatus>(report.status);
  const [memo, setMemo] = useState(report.memo ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSaved(false);
    setError(null);
    try {
      const result = await api.patch<ReportDetail>(
        `${REPORT_BASE_PATH}/${report.pk}`,
        { status, memo },
      );
      onSaved(result);
      setMemo(result.memo ?? "");
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err, "저장하지 못했습니다."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="card template-form" onSubmit={handleSubmit}>
      <label>
        상태
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as ReportStatus)}
        >
          {Object.entries(REPORT_STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        처리 메모
        <textarea
          rows={4}
          maxLength={REPORT_MEMO_MAX_LENGTH}
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
        />
      </label>
      {error && <p className="error-text">{error}</p>}
      {saved && <p className="placeholder">저장했습니다.</p>}
      <button className="button small" type="submit" disabled={submitting}>
        저장
      </button>
    </form>
  );
}
