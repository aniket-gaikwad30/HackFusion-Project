import { useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Icons } from "../components/admin/AdminIcons";
import { ConfirmModal } from "../components/admin/AdminUI";
import NotificationBell from "../components/admin/NotificationBell";

const NAV_ITEMS = [
  { label: "Dashboard", to: "/admin", icon: Icons.dashboard, end: true },
  { label: "All Grievances", to: "/admin/grievances", icon: Icons.fileText, end: true },
  { label: "Pending Grievances", to: "/admin/grievances/pending", icon: Icons.clock },
  { label: "Under Review", to: "/admin/grievances/review", icon: Icons.eye },
  { label: "Resolved Grievances", to: "/admin/grievances/resolved", icon: Icons.checkCircle },
  { label: "Escalated Grievances", to: "/admin/grievances/escalated", icon: Icons.alertTriangle },
  { label: "Officers", to: "/admin/officers", icon: Icons.users },
  { label: "Departments", to: "/admin/departments", icon: Icons.building },
  { label: "Analytics", to: "/admin/analytics", icon: Icons.barChart },
  { label: "Recurring Hotspots", to: "/admin/hotspots", icon: Icons.alertTriangle },
  { label: "Policy & Extensions", to: "/admin/extensions", icon: Icons.shield },
];

const PAGE_TITLES = {
  "/admin": "Dashboard Overview",
  "/admin/grievances": "All Grievances",
  "/admin/grievances/pending": "Pending Grievances",
  "/admin/grievances/review": "Under Review",
  "/admin/grievances/resolved": "Resolved Grievances",
  "/admin/grievances/escalated": "Escalated Grievances",
  "/admin/officers": "Officer Management",
  "/admin/departments": "Department Management",
  "/admin/analytics": "System Analytics",
  "/admin/hotspots": "Recurring Hotspots & Root Causes",
  "/admin/extensions": "Policy, Security & Extensions Hub",
};

const AdminLayout = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);

  const user = (() => {
    try {
      return JSON.parse(localStorage.getItem("user") || "{}");
    } catch {
      return {};
    }
  })();

  const pageTitle = location.pathname.startsWith("/admin/grievances/") &&
    !PAGE_TITLES[location.pathname]
    ? "Grievance Details"
    : PAGE_TITLES[location.pathname] || "Administration";

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    navigate("/login", { replace: true });
  };

  const renderNavLinks = (isCollapsed = false) => (
    <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Admin navigation">
      {NAV_ITEMS.map((item) => {
        const ItemIcon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={() => setMobileOpen(false)}
            title={isCollapsed ? item.label : undefined}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
              } ${isCollapsed ? "justify-center px-2" : ""}`
            }
          >
            <ItemIcon className="w-4.5 h-4.5 shrink-0" />
            {!isCollapsed && <span className="truncate">{item.label}</span>}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Mobile Drawer */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-slate-900 text-white flex flex-col transform transition-transform duration-200 lg:hidden ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <img
              src="/logo.jpeg"
              alt="SAMADHAN AI Logo"
              className="w-8 h-8 rounded-lg object-cover shrink-0"
            />
            <div>
              <p className="text-sm font-bold leading-tight">SAMADHAN</p>
              <p className="text-[10px] text-slate-400 tracking-wider uppercase">Admin Portal</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="text-slate-400 hover:text-white p-1"
            aria-label="Close sidebar"
          >
            <Icons.x className="w-5 h-5" />
          </button>
        </div>

        {renderNavLinks(false)}

        <div className="p-3 border-t border-slate-800">
          <button
            type="button"
            onClick={() => setLogoutOpen(true)}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:bg-rose-950/60 hover:text-rose-200 transition-colors"
          >
            <Icons.logout className="w-4.5 h-4.5 shrink-0" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col bg-slate-900 text-white fixed inset-y-0 left-0 z-30 transition-all duration-200 ${
          collapsed ? "w-[72px]" : "w-64"
        }`}
      >
        <div
          className={`h-16 border-b border-slate-800 flex items-center ${
            collapsed ? "justify-center px-2" : "justify-between px-5"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/logo.jpeg"
              alt="SAMADHAN AI Logo"
              className="w-8 h-8 rounded-lg object-cover shrink-0"
            />
            {!collapsed && (
              <div className="min-w-0">
                <p className="text-sm font-bold leading-tight truncate">SAMADHAN</p>
                <p className="text-[10px] text-slate-400 tracking-wider uppercase">Admin Portal</p>
              </div>
            )}
          </div>
          {!collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              className="text-slate-400 hover:text-white p-1 rounded-md hover:bg-slate-800"
              aria-label="Collapse sidebar"
            >
              <Icons.chevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>

        {collapsed && (
          <div className="flex justify-center pt-3">
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              className="text-slate-400 hover:text-white p-1.5 rounded-md hover:bg-slate-800"
              aria-label="Expand sidebar"
            >
              <Icons.chevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {renderNavLinks(collapsed)}

        <div className="p-3 border-t border-slate-800 space-y-1">
          <button
            type="button"
            onClick={() => setLogoutOpen(true)}
            title={collapsed ? "Logout" : undefined}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:bg-rose-950/60 hover:text-rose-200 transition-colors ${
              collapsed ? "justify-center px-2" : ""
            }`}
          >
            <Icons.logout className="w-4.5 h-4.5 shrink-0" />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-all duration-200 ${
          collapsed ? "lg:pl-[72px]" : "lg:pl-64"
        }`}
      >
        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:bg-slate-100 rounded-lg"
              aria-label="Open navigation menu"
            >
              <Icons.menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Government Grievance Administration
              </p>
              <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
                {pageTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <NotificationBell />
            <div className="h-6 w-px bg-slate-200 hidden sm:block" />
            <div className="hidden sm:flex flex-col items-end">
              <span className="text-sm font-semibold text-slate-800 leading-tight">
                {user?.name || "Administrator"}
              </span>
              <span className="text-[11px] font-medium text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full mt-0.5">
                {user?.role || "ADMIN"}
              </span>
            </div>
            <div className="w-9 h-9 rounded-full bg-slate-900 text-white flex items-center justify-center text-sm font-semibold">
              {(user?.name || "A").charAt(0).toUpperCase()}
            </div>
          </div>
        </header>

        {/* Page Container */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      <ConfirmModal
        open={logoutOpen}
        title="Sign out of Admin Portal?"
        description="You will need to sign in again with your administrator credentials to access this portal."
        confirmLabel="Logout"
        confirmVariant="danger"
        onCancel={() => setLogoutOpen(false)}
        onConfirm={handleLogout}
      />
    </div>
  );
};

export default AdminLayout;
