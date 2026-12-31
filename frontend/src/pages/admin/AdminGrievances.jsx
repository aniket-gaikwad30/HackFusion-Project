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
import { formatDate } from "../../components/admin/formatters";
import EscalatedControls from "../../components/admin/EscalatedControls";

const VIEW_META = {
  all: {
    title: "All Grievances",
    subtitle: "Search, filter, sort, and manage all submitted citizen grievances.",
  },
  pending: {
    title: "Pending Grievances",
    subtitle: "New submissions, human-review flagged cases, and queued grievances awaiting action.",
  },
  review: {
    title: "Under Review",
    subtitle: "Grievances actively under review or in progress by departments.",
  },
  resolved: {
    title: "Resolved Grievances",
    subtitle: "Completed grievances with recorded resolution summaries.",
  },
  escalated: {
    title: "Escalated Grievances",
    subtitle: "High-attention cases escalated to senior authorities.",
  },
};

const CATEGORIES = ["SCHOLARSHIP", "ELECTRICITY", "HARASSMENT", "OTHER"];
const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"];
const STATUSES = [
  "SUBMITTED",
  "HUMAN_REVIEW",
  "PENDING",
  "UNDER_REVIEW",
  "IN_PROGRESS",
  "ESCALATED",
  "RESOLVED",
  "REJECTED",
];

const AdminGrievances = ({ statusGroup = "all" }) => {
  const meta = VIEW_META[statusGroup] || VIEW_META.all;

  const [grievances, setGrievances] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [districts, setDistricts] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showFilters, setShowFilters] = useState(false);

  const [searchInput, setSearchInput] = useState("");
  const [filters, setFilters] = useState({
    search: "",
    category: "",
    status: "",
    priority: "",
    department: "",
    district: "",
    sensitive: "",
    fromDate: "",
    toDate: "",
    sortBy: "createdAt",
    sortOrder: "desc",
    page: 1,
    limit: 10,
  });

  useEffect(() => {
    adminService
      .getDepartments()
      .then((res) => setDepartments(res.departments || []))
      .catch(() => {});
  }, []);

  const [refreshKey, setRefreshKey] = useState(0);

  const fetchGrievances = useCallback(() => {
    setLoading(true);
    setError("");
    setRefreshKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let active = true;
    adminService
      .getGrievances({
        ...filters,
        statusGroup: statusGroup === "all" ? "" : statusGroup,
      })
      .then((res) => {
        if (!active) return;
        setGrievances(res.grievances || []);
        setPagination(res.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 });
        if (Array.isArray(res.districts)) {
          setDistricts(res.districts);
        }
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err.response?.data?.message || "Failed to load grievances.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters, statusGroup, refreshKey]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setFilters((prev) => ({ ...prev, search: searchInput.trim(), page: 1 }));
  };

  const updateFilter = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value, page: 1 }));
  };

  const clearFilters = () => {
    setSearchInput("");
    setFilters({
      search: "",
      category: "",
      status: "",
      priority: "",
      department: "",
      district: "",
      sensitive: "",
      fromDate: "",
      toDate: "",
      sortBy: "createdAt",
      sortOrder: "desc",
      page: 1,
      limit: 10,
    });
  };

  const activeFilterCount = [
    filters.category,
    filters.status,
    filters.priority,
    filters.department,
    filters.district,
    filters.sensitive,
    filters.fromDate,
    filters.toDate,
  ].filter(Boolean).length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{meta.title}</h2>
          <p className="text-sm text-slate-500 mt-0.5">{meta.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={fetchGrievances}
          className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 self-start sm:self-auto"
        >
          <Icons.refresh className="w-4 h-4" />
          Refresh
        </button>
      </div>

      {/* Escalated Grievances SLA, Human Intervention & Demo Controls */}
      {statusGroup === "escalated" && (
        <EscalatedControls grievances={grievances} onRefresh={fetchGrievances} />
      )}

      {/* Search & Filter Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row gap-3">
          <form onSubmit={handleSearchSubmit} className="flex-1 flex gap-2">
            <div className="relative flex-1">
              <Icons.search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search reference number, citizen name/email, location..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
            >
              Search
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Sort by"
              value={`${filters.sortBy}:${filters.sortOrder}`}
              onChange={(e) => {
                const [sortBy, sortOrder] = e.target.value.split(":");
                setFilters((prev) => ({ ...prev, sortBy, sortOrder, page: 1 }));
              }}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="createdAt:desc">Newest first</option>
              <option value="createdAt:asc">Oldest first</option>
              <option value="priority:desc">Highest priority</option>
              <option value="priority:asc">Lowest priority</option>
            </select>

            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium border rounded-lg transition ${
                showFilters || activeFilterCount > 0
                  ? "bg-blue-50 text-blue-700 border-blue-200"
                  : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
              }`}
            >
              <Icons.filter className="w-4 h-4" />
              Filters
              {activeFilterCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold bg-blue-600 text-white rounded-full">
                  {activeFilterCount}
                </span>
              )}
            </button>

            {(activeFilterCount > 0 || filters.search) && (
              <button
                type="button"
                onClick={clearFilters}
                className="px-3 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50 rounded-lg"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {showFilters && (
          <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Category</label>
              <select
                value={filters.category}
                onChange={(e) => updateFilter("category", e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">All Categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            {statusGroup === "all" && (
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Status</label>
                <select
                  value={filters.status}
                  onChange={(e) => updateFilter("status", e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">All Statuses</option>
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>{s.replace(/_/g, " ")}</option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Priority</label>
              <select
                value={filters.priority}
                onChange={(e) => updateFilter("priority", e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">All Priorities</option>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Department</label>
              <select
                value={filters.department}
                onChange={(e) => updateFilter("department", e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">All Departments</option>
                <option value="unassigned">Unassigned</option>
                {departments.map((d) => (
                  <option key={d._id} value={d._id}>{d.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">District / Location</label>
              <select
                value={filters.district}
                onChange={(e) => updateFilter("district", e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">All Locations</option>
                {districts.map((dist) => (
                  <option key={dist} value={dist}>{dist}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Sensitivity</label>
              <select
                value={filters.sensitive}
                onChange={(e) => updateFilter("sensitive", e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">All Cases</option>
                <option value="true">Sensitive Only</option>
                <option value="false">Standard Only</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">From Date</label>
              <input
                type="date"
                value={filters.fromDate}
                onChange={(e) => updateFilter("fromDate", e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">To Date</label>
              <input
                type="date"
                value={filters.toDate}
                onChange={(e) => updateFilter("toDate", e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              />
            </div>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <LoadingSpinner label="Fetching grievances..." />
        ) : error ? (
          <div className="p-8 text-center">
            <p className="text-sm text-rose-700 font-medium">{error}</p>
            <button
              type="button"
              onClick={fetchGrievances}
              className="mt-3 px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg"
            >
              Retry
            </button>
          </div>
        ) : grievances.length === 0 ? (
          <EmptyState
            title="No matching grievances found"
            description="Try adjusting your search query or clearing active filters."
            action={
              (activeFilterCount > 0 || filters.search) && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Clear filters
                </button>
              )
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3.5 font-semibold whitespace-nowrap">Reference</th>
                    <th className="px-4 py-3.5 font-semibold whitespace-nowrap">Citizen</th>
                    <th className="px-4 py-3.5 font-semibold whitespace-nowrap">Category</th>
                    <th className="px-4 py-3.5 font-semibold">Description</th>
                    <th className="px-4 py-3.5 font-semibold whitespace-nowrap">Location</th>
                    <th className="px-4 py-3.5 font-semibold whitespace-nowrap">Date</th>
                    <th className="px-4 py-3.5 font-semibold whitespace-nowrap">Priority</th>
                    <th className="px-4 py-3.5 font-semibold whitespace-nowrap">Department</th>
                    <th className="px-4 py-3.5 font-semibold whitespace-nowrap">Officer</th>
                    <th className="px-4 py-3.5 font-semibold whitespace-nowrap">Status</th>
                    <th className="px-4 py-3.5 font-semibold text-right whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {grievances.map((g) => (
                    <tr key={g._id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="font-mono text-xs font-semibold text-slate-900">
                          {g.referenceNumber}
                        </div>
                        <div className="flex items-center gap-1 mt-1 flex-wrap">
                          {g.sensitive && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">
                              SENSITIVE
                            </span>
                          )}
                          {g.needsHumanReview && !["RESOLVED", "REJECTED"].includes(g.status) && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                              REVIEW
                            </span>
                          )}
                          {g.escalation?.level > 0 && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-800">
                              L{g.escalation.level} {g.escalation.ownerRole}
                            </span>
                          )}
                          {g.escalation?.needsHumanIntervention && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-600 text-white">
                              HUMAN INTERVENTION
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <p className="font-medium text-slate-800 text-xs">{g.citizen?.name || "Unknown"}</p>
                        {g.citizen?.email && (
                          <p className="text-[11px] text-slate-500">{g.citizen.email}</p>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <CategoryBadge category={g.category} />
                      </td>
                      <td className="px-4 py-3.5 max-w-[240px]">
                        <p className="text-xs text-slate-600 line-clamp-2" title={g.description}>
                          {g.description || "No description"}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600 max-w-[140px] truncate" title={g.location}>
                        {g.location}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                        {formatDate(g.createdAt)}
                      </td>
                      <td className="px-4 py-3.5">
                        <PriorityBadge priority={g.priority} />
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-700 whitespace-nowrap">
                        {g.assignedDepartment?.name || (
                          <span className="text-slate-400 italic">Unassigned</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-700 whitespace-nowrap">
                        {g.assignedOfficer?.name || (
                          <span className="text-slate-400 italic">Unassigned</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge status={g.status} />
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <Link
                          to={`/admin/grievances/${g._id}`}
                          className="inline-flex items-center px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 rounded-md hover:bg-blue-100"
                        >
                          Manage
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="px-4 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
              <p>
                Showing{" "}
                <span className="font-semibold text-slate-900">
                  {(pagination.page - 1) * pagination.limit + 1}
                </span>
                –
                <span className="font-semibold text-slate-900">
                  {Math.min(pagination.page * pagination.limit, pagination.total)}
                </span>{" "}
                of <span className="font-semibold text-slate-900">{pagination.total}</span>{" "}
                grievance(s)
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => setFilters((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }))}
                  className="px-3 py-1.5 font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Previous
                </button>
                <span className="px-2 font-medium text-slate-700">
                  Page {pagination.page} of {pagination.totalPages}
                </span>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() =>
                    setFilters((prev) => ({
                      ...prev,
                      page: Math.min(pagination.totalPages, prev.page + 1),
                    }))
                  }
                  className="px-3 py-1.5 font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default AdminGrievances;
