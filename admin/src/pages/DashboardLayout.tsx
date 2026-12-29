import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { clearAccessToken } from "../lib/auth";
import { CurrentManagerProvider } from "../lib/current-manager";
import { DEV_USER_DELETE_ENABLED } from "../lib/dev-user-delete";

// 메뉴 자리만 둠. 기능은 각 하위 이슈에서 추가
export const PLACEHOLDER_MENUS: { path: string; label: string }[] = [];

const NAV_ITEMS = [
  { to: "/", label: "홈", end: true },
  { to: "/users", label: "회원", end: false },
  { to: "/consents", label: "이용약관", end: false },
  ...PLACEHOLDER_MENUS.map((menu) => ({
    to: `/${menu.path}`,
    label: menu.label,
    end: false,
  })),
  { to: "/interests", label: "관심분야", end: false },
  { to: "/coffee-chats", label: "커피챗 요청", end: false },
  { to: "/reports", label: "신고", end: false },
  { to: "/notification-logs", label: "알림 발송 결과", end: false },
  { to: "/aligo-status", label: "알리고 현황", end: false },
  { to: "/business-cards", label: "현업자 명함", end: false },
  { to: "/companies", label: "회사", end: false },
  { to: "/departments", label: "학과", end: false },
  { to: "/admin-accounts", label: "어드민 계정", end: false },
  { to: "/audit-logs", label: "감사 로그", end: false },
  { to: "/access-logs", label: "접근 로그", end: false },
  ...(DEV_USER_DELETE_ENABLED
    ? [{ to: "/dev-users", label: "완전탈퇴 (개발용)", end: false }]
    : []),
];

export function DashboardLayout() {
  const navigate = useNavigate();

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-title">Cheers Admin</div>
        <nav className="sidebar-nav">
          {NAV_ITEMS.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end}>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <button
          className="button secondary"
          onClick={() => {
            clearAccessToken();
            navigate("/login", { replace: true });
          }}
        >
          로그아웃
        </button>
      </aside>
      <main className="main">
        <CurrentManagerProvider>
          <Outlet />
        </CurrentManagerProvider>
      </main>
    </div>
  );
}
