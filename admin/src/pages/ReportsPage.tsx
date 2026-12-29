import { Link } from "react-router-dom";
import { formatDateTime } from "../lib/coffee-chat";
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
      <div className="page-header">
        <h2>신고</h2>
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
        {result?.total === 0 && (
          <p className="placeholder">조건에 맞는 신고가 없습니다.</p>
        )}
        {result && result.total > 0 && (
          <Pagination
            page={result.page}
            size={result.size}
            total={result.total}
            onChange={goToPage}
          />
        )}
      </div>
    </>
  );
}
