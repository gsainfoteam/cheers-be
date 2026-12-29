import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { errorMessage, formatDateTime, PageResponse } from "../lib/coffee-chat";
import { Report, REPORT_BASE_PATH, REPORT_STATUS_LABELS } from "../lib/report";
import { usePagedList } from "../lib/use-paged-list";
import { Pagination } from "./Pagination";
import { ReportPartyName } from "./ReportPartyName";

// reported_user_pk는 상세 화면의 "이 사람이 받은 신고" 링크가 URL로 넘김
const FILTER_KEYS = ["status", "reported_user_pk"];

export function ReportsPage() {
  const { params, result, error, search, goToPage, formKey } =
    usePagedList<Report>(
      REPORT_BASE_PATH,
      FILTER_KEYS,
      "신고 목록을 불러오지 못했습니다.",
    );
  const read = (key: string) => params.get(key) ?? "";

  return (
    <>
      <PendingReports />

      <section className="detail-section">
        <div className="page-header">
          <h2>전체 신고</h2>
        </div>

        <form key={formKey} className="inline-form" onSubmit={search}>
          <select name="status" defaultValue={read("status")} aria-label="상태">
            <option value="">전체 상태</option>
            {Object.entries(REPORT_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <input
            type="date"
            name="from"
            defaultValue={read("from")}
            aria-label="접수일 시작"
          />
          <input
            type="date"
            name="to"
            defaultValue={read("to")}
            aria-label="접수일 끝"
          />
          <button className="button small" type="submit">
            검색
          </button>
        </form>

        {params.get("reported_user_pk") && (
          <p className="placeholder">
            한 회원이 받은 신고만 보는 중입니다. 검색하면 해제됩니다.
          </p>
        )}
        {error && <p className="error-text">{error}</p>}

        <ReportTable
          result={result}
          error={error}
          emptyText="조건에 맞는 신고가 없습니다."
          onPageChange={goToPage}
        />
      </section>
    </>
  );
}

// 아직 처리하지 않은(접수) 신고만. 아래 목록의 필터 · 페이지와 따로 움직임
function PendingReports() {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<PageResponse<Report> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    api
      .get<PageResponse<Report>>(
        `${REPORT_BASE_PATH}?status=pending&page=${page}`,
      )
      .then((res) => {
        if (stale) return;
        setResult(res);
        setError(null);
      })
      .catch((err: unknown) => {
        if (stale) return;
        setResult(null);
        setError(errorMessage(err, "미처리 신고를 불러오지 못했습니다."));
      });
    return () => {
      stale = true;
    };
  }, [page]);

  return (
    <>
      <div className="page-header">
        <h2>미처리 신고{result && ` (${result.total})`}</h2>
      </div>
      {error && <p className="error-text">{error}</p>}
      <ReportTable
        result={result}
        error={error}
        emptyText="미처리 신고가 없습니다."
        onPageChange={setPage}
      />
    </>
  );
}

function ReportTable({
  result,
  error,
  emptyText,
  onPageChange,
}: {
  result: PageResponse<Report> | null;
  error: string | null;
  emptyText: string;
  onPageChange: (page: number) => void;
}) {
  return (
    <div className="card">
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>접수 시각</th>
              <th>상태</th>
              <th>사유</th>
              <th>신고자</th>
              <th>피신고자</th>
            </tr>
          </thead>
          <tbody>
            {result?.items.map((report) => (
              <tr key={report.pk}>
                <td>
                  <Link to={`/reports/${report.pk}`}>
                    {formatDateTime(report.created_at)}
                  </Link>
                </td>
                <td>{REPORT_STATUS_LABELS[report.status]}</td>
                <td>{report.reason.label}</td>
                <td>
                  <ReportPartyName party={report.reporter} />
                </td>
                <td>
                  <ReportPartyName party={report.reported} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!result && !error && <p className="placeholder">불러오는 중...</p>}
      {result?.total === 0 && <p className="placeholder">{emptyText}</p>}
      {result && result.total > 0 && (
        <Pagination
          page={result.page}
          size={result.size}
          total={result.total}
          onChange={onPageChange}
        />
      )}
    </div>
  );
}
