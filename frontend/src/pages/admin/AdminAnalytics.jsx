import { useEffect, useState, useCallback } from "react";
import adminService from "../../services/adminService";
import { Icons } from "../../components/admin/AdminIcons";
import {
  LoadingSpinner,
  EmptyState,
} from "../../components/admin/AdminUI";
import { formatHours } from "../../components/admin/formatters";
import {
  DonutChart,
  HorizontalBarChart,
  MonthlyBarChart,
} from "../../components/admin/AdminCharts";

const AdminAnalytics = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [refreshKey, setRefreshKey] = useState(0);

  const fetchAnalytics = useCallback(() => {
    setLoading(true);
    setError("");
    setRefreshKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let active = true;
    adminService
      .getAnalytics()
      .then((res) => {
        if (!active) return;
        setData(res);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err.response?.data?.message || "Failed to load analytics.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  if (loading) {
    return <LoadingSpinner label="Computing analytics from MongoDB..." />;
  }

  if (error) {
    return (
      <div className="bg-white rounded-xl border border-rose-200 p-8 text-center">
        <p className="text-sm font-medium text-rose-700">{error}</p>
        <button
          type="button"
          onClick={fetchAnalytics}
          className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg"
        >
          <Icons.refresh className="w-4 h-4" />
          Retry
        </button>
      </div>
    );
  }

  const metrics = data?.resolutionMetrics || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">System Analytics</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Performance metrics, trend comparisons, and workload distribution from live database records.
          </p>
        </div>
        <button
          type="button"
          onClick={fetchAnalytics}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 self-start sm:self-auto"
        >
          <Icons.refresh className="w-4 h-4" />
          Refresh
        </button>
      </div>

      {/* Key Metrics */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Total Cases</p>
          <p className="text-2xl font-bold text-slate-900 mt-2 tabular-nums">
            {metrics.totalGrievances ?? 0}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Resolution Rate</p>
          <p className="text-2xl font-bold text-emerald-700 mt-2 tabular-nums">
            {metrics.resolutionRate ?? 0}%
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Avg. Resolution</p>
          <p className="text-2xl font-bold text-indigo-700 mt-2 tabular-nums">
            {formatHours(metrics.averageResolutionHours)}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Escalation Rate</p>
          <p className="text-2xl font-bold text-rose-700 mt-2 tabular-nums">
            {metrics.escalationRate ?? 0}%
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Sensitive Cases</p>
          <p className="text-2xl font-bold text-amber-700 mt-2 tabular-nums">
            {metrics.sensitiveCount ?? 0}
          </p>
        </div>
      </section>

      {/* 12-Month Trend */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
        <h3 className="text-sm font-semibold text-slate-900">
          12-Month Submissions vs. Resolutions
        </h3>
        <p className="text-xs text-slate-500 mt-0.5 mb-4">
          Comparison of incoming grievances and resolved cases per month.
        </p>
        <MonthlyBarChart
          data={data?.monthlySubmissions || []}
          secondaryData={data?.monthlyResolved || []}
          primaryLabel="Submitted"
          secondaryLabel="Resolved"
        />
      </section>

      {/* Breakdowns */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">By Status</h3>
          <DonutChart data={data?.byStatus || []} labelKey="status" valueKey="count" />
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">By Category</h3>
          <HorizontalBarChart data={data?.byCategory || []} labelKey="category" valueKey="count" />
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">By Priority</h3>
          <HorizontalBarChart data={data?.byPriority || []} labelKey="priority" valueKey="count" />
        </div>
      </section>

      {/* District Distribution */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
        <h3 className="text-sm font-semibold text-slate-900 mb-4">
          District / Location Distribution
        </h3>
        <HorizontalBarChart data={data?.byDistrict || []} labelKey="location" valueKey="count" />
      </section>

      {/* Department & Officer Workload Tables */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">Department Workload</h3>
          </div>
          {!data?.departmentWorkload?.length ? (
            <EmptyState
              title="No department assignments yet"
              description="Assign grievances to departments to track workload here."
            />
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-semibold">Department</th>
                  <th className="px-4 py-3 font-semibold text-right">Total</th>
                  <th className="px-4 py-3 font-semibold text-right">Active</th>
                  <th className="px-6 py-3 font-semibold text-right">Resolved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.departmentWorkload.map((d) => (
                  <tr key={d.departmentId}>
                    <td className="px-6 py-3 font-medium text-slate-900">
                      {d.name} <span className="text-xs text-slate-400">({d.code})</span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">{d.total}</td>
                    <td className="px-4 py-3 text-right text-amber-700 tabular-nums">{d.pending}</td>
                    <td className="px-6 py-3 text-right text-emerald-700 tabular-nums">{d.resolved}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">Officer Workload</h3>
          </div>
          {!data?.officerWorkload?.length ? (
            <EmptyState
              title="No officer assignments yet"
              description="Assign grievances to officers to track resolution throughput here."
            />
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-semibold">Officer</th>
                  <th className="px-4 py-3 font-semibold text-right">Total</th>
                  <th className="px-4 py-3 font-semibold text-right">Active</th>
                  <th className="px-6 py-3 font-semibold text-right">Resolved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.officerWorkload.map((o) => (
                  <tr key={o.officerId}>
                    <td className="px-6 py-3">
                      <p className="font-medium text-slate-900">{o.name}</p>
                      {o.email && <p className="text-xs text-slate-500">{o.email}</p>}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">{o.total}</td>
                    <td className="px-4 py-3 text-right text-amber-700 tabular-nums">{o.pending}</td>
                    <td className="px-6 py-3 text-right text-emerald-700 tabular-nums">{o.resolved}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
};

export default AdminAnalytics;
