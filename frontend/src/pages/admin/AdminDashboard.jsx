import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import adminService from "../../services/adminService";
import { Icons } from "../../components/admin/AdminIcons";
import {
  StatusBadge,
  PriorityBadge,
  CategoryBadge,
  LoadingSpinner,
  EmptyState,
} from "../../components/admin/AdminUI";
import { formatDate, formatHours } from "../../components/admin/formatters";
import {
  DonutChart,
  HorizontalBarChart,
  MonthlyBarChart,
} from "../../components/admin/AdminCharts";

const STAT_CARDS = [
  { key: "totalGrievances", label: "Total Grievances", icon: Icons.fileText, tone: "bg-slate-100 text-slate-700" },
  { key: "pendingGrievances", label: "Pending", icon: Icons.clock, tone: "bg-amber-50 text-amber-700" },
  { key: "underReviewGrievances", label: "Under Review", icon: Icons.eye, tone: "bg-blue-50 text-blue-700" },
  { key: "resolvedGrievances", label: "Resolved", icon: Icons.checkCircle, tone: "bg-emerald-50 text-emerald-700" },
  { key: "rejectedGrievances", label: "Rejected", icon: Icons.xCircle, tone: "bg-zinc-100 text-zinc-700" },
  { key: "escalatedGrievances", label: "Escalated", icon: Icons.alertTriangle, tone: "bg-rose-50 text-rose-700" },
  { key: "highPriorityGrievances", label: "High Priority", icon: Icons.flag, tone: "bg-orange-50 text-orange-700" },
  { key: "averageResolutionHours", label: "Avg. Resolution Time", icon: Icons.barChart, tone: "bg-indigo-50 text-indigo-700", isDuration: true },
];

const AdminDashboard = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [refreshKey, setRefreshKey] = useState(0);

  const fetchDashboard = useCallback(() => {
    setLoading(true);
    setError("");
    setRefreshKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let active = true;
    adminService
      .getDashboard()
      .then((result) => {
        if (!active) return;
        setData(result);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err.response?.data?.message || "Failed to load dashboard statistics.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  if (loading) {
    return <LoadingSpinner label="Loading dashboard metrics from database..." />;
  }

  if (error) {
    return (
      <div className="bg-white rounded-xl border border-rose-200 p-8 text-center">
        <p className="text-sm font-medium text-rose-700">{error}</p>
        <button
          type="button"
          onClick={fetchDashboard}
          className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
        >
          <Icons.refresh className="w-4 h-4" />
          Retry
        </button>
      </div>
    );
  }

  const stats = data?.stats || {};
  const charts = data?.charts || {};
  const recent = data?.recentGrievances || [];

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Administrative Summary</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Live grievance statistics across {stats.activeDepartments || 0} active departments and{" "}
            {stats.activeOfficers || 0} active officers.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={fetchDashboard}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <Icons.refresh className="w-4 h-4" />
            Refresh
          </button>
          <Link
            to="/admin/grievances"
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
          >
            Manage Grievances
          </Link>
        </div>
      </div>

      {/* Attention Banner */}
      {(stats.humanReviewFlagged > 0 || stats.sensitiveGrievances > 0) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
          <div className="flex items-start gap-3">
            <Icons.alertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-sm">
              <span className="font-semibold">Attention required:</span>{" "}
              {stats.humanReviewFlagged || 0} open grievance(s) flagged for human review
              {stats.sensitiveGrievances > 0
                ? `, and ${stats.sensitiveGrievances} sensitive complaint(s) recorded.`
                : "."}
            </div>
          </div>
          <Link
            to="/admin/grievances/pending"
            className="text-xs font-semibold text-amber-900 underline underline-offset-2 whitespace-nowrap"
          >
            Review Queue →
          </Link>
        </div>
      )}

      {/* KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {STAT_CARDS.map((card) => {
          const CardIcon = card.icon;
          const rawValue = stats[card.key];
          const displayValue = card.isDuration
            ? formatHours(rawValue)
            : rawValue ?? 0;

          return (
            <div
              key={card.key}
              className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                    {card.label}
                  </p>
                  <p className="text-2xl font-bold text-slate-900 mt-2 tabular-nums">
                    {displayValue}
                  </p>
                </div>
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${card.tone}`}>
                  <CardIcon className="w-5 h-5" />
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {/* Charts Row 1 */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">Grievances by Status</h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-5">
            Distribution of all submitted grievances by current lifecycle stage.
          </p>
          <DonutChart data={charts.byStatus || []} labelKey="status" valueKey="count" />
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">Monthly Grievance Submissions</h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-5">
            Submissions recorded over the last 6 months.
          </p>
          <MonthlyBarChart data={charts.monthlySubmissions || []} />
        </div>
      </section>

      {/* Charts Row 2 */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">Grievances by Category</h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-5">
            Volume of complaints grouped by detected category.
          </p>
          <HorizontalBarChart
            data={charts.byCategory || []}
            labelKey="category"
            valueKey="count"
          />
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">District-wise Distribution</h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-5">
            Top locations by submitted grievance count.
          </p>
          <HorizontalBarChart
            data={charts.byDistrict || []}
            labelKey="location"
            valueKey="count"
          />
        </div>
      </section>

      {/* Recent Grievances */}
      <section className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Recent Grievances</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Latest confirmed citizen submissions awaiting or undergoing action.
            </p>
          </div>
          <Link
            to="/admin/grievances"
            className="text-xs font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap"
          >
            View all →
          </Link>
        </div>

        {recent.length === 0 ? (
          <EmptyState
            title="No grievances submitted yet"
            description="Submitted citizen grievances will appear here automatically."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-semibold">Reference</th>
                  <th className="px-6 py-3 font-semibold">Citizen</th>
                  <th className="px-6 py-3 font-semibold">Category</th>
                  <th className="px-6 py-3 font-semibold">Location</th>
                  <th className="px-6 py-3 font-semibold">Priority</th>
                  <th className="px-6 py-3 font-semibold">Status</th>
                  <th className="px-6 py-3 font-semibold">Submitted</th>
                  <th className="px-6 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recent.map((g) => (
                  <tr key={g._id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3.5 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {g.referenceNumber}
                    </td>
                    <td className="px-6 py-3.5 text-slate-700 whitespace-nowrap">
                      {g.citizen?.name || "Unknown"}
                    </td>
                    <td className="px-6 py-3.5">
                      <CategoryBadge category={g.category} />
                    </td>
                    <td className="px-6 py-3.5 text-slate-600 max-w-[180px] truncate">
                      {g.location}
                    </td>
                    <td className="px-6 py-3.5">
                      <PriorityBadge priority={g.priority} />
                    </td>
                    <td className="px-6 py-3.5">
                      <StatusBadge status={g.status} />
                    </td>
                    <td className="px-6 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                      {formatDate(g.createdAt)}
                    </td>
                    <td className="px-6 py-3.5 text-right whitespace-nowrap">
                      <Link
                        to={`/admin/grievances/${g._id}`}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-800"
                      >
                        Inspect →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

export default AdminDashboard;
