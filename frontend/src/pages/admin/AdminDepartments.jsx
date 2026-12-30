import { useEffect, useState, useCallback } from "react";
import adminService from "../../services/adminService";
import { Icons } from "../../components/admin/AdminIcons";
import {
  LoadingSpinner,
  EmptyState,
  ConfirmModal,
  ToastContainer,
  CategoryBadge,
} from "../../components/admin/AdminUI";
import { useToast } from "../../components/admin/useToast";

const CATEGORIES = ["SCHOLARSHIP", "ELECTRICITY", "HARASSMENT", "OTHER"];

const AdminDepartments = () => {
  const toast = useToast();

  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    name: "",
    code: "",
    description: "",
    categories: [],
  });

  const [toggleTarget, setToggleTarget] = useState(null);

  const [refreshKey, setRefreshKey] = useState(0);

  const loadDepartments = useCallback(() => {
    setLoading(true);
    setError("");
    setRefreshKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let active = true;
    adminService
      .getDepartments()
      .then((res) => {
        if (!active) return;
        setDepartments(res.departments || []);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err.response?.data?.message || "Failed to load departments.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  const toggleCategory = (cat) => {
    setForm((prev) => ({
      ...prev,
      categories: prev.categories.includes(cat)
        ? prev.categories.filter((c) => c !== cat)
        : [...prev.categories, cat],
    }));
  };

  const handleCreate = async () => {
    if (!form.name.trim() || !form.code.trim()) {
      toast.error("Department name and code are required.");
      return;
    }

    setSubmitting(true);
    try {
      await adminService.createDepartment({
        name: form.name.trim(),
        code: form.code.trim().toUpperCase(),
        description: form.description.trim(),
        categories: form.categories,
      });
      toast.success("Department created successfully.");
      setCreateOpen(false);
      setForm({ name: "", code: "", description: "", categories: [] });
      await loadDepartments();
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to create department.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async () => {
    if (!toggleTarget) return;
    setSubmitting(true);
    try {
      await adminService.updateDepartment(toggleTarget._id, {
        isActive: !toggleTarget.isActive,
      });
      toast.success(
        !toggleTarget.isActive ? "Department activated." : "Department deactivated."
      );
      setToggleTarget(null);
      await loadDepartments();
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to update department.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Department Management</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Organize government departments, mapped grievance categories, and staff capacity.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadDepartments}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <Icons.refresh className="w-4 h-4" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
          >
            <Icons.plus className="w-4 h-4" />
            Add Department
          </button>
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200">
          <LoadingSpinner label="Loading departments..." />
        </div>
      ) : error ? (
        <div className="bg-white rounded-xl border border-rose-200 p-8 text-center">
          <p className="text-sm font-medium text-rose-700">{error}</p>
          <button
            type="button"
            onClick={loadDepartments}
            className="mt-3 px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg"
          >
            Retry
          </button>
        </div>
      ) : departments.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200">
          <EmptyState
            icon={<Icons.building className="w-6 h-6" />}
            title="No departments configured"
            description="Create departments such as Scholarship, Electricity, Education, or Women & Child Development."
            action={
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
              >
                <Icons.plus className="w-4 h-4" />
                Create First Department
              </button>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {departments.map((dept) => (
            <div
              key={dept._id}
              className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      {dept.code}
                    </span>
                    <h3 className="text-base font-semibold text-slate-900 mt-2">
                      {dept.name}
                    </h3>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                      dept.isActive
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {dept.isActive ? "Active" : "Inactive"}
                  </span>
                </div>

                <p className="text-xs text-slate-500 leading-relaxed min-h-[32px]">
                  {dept.description || "No description provided."}
                </p>

                {dept.categories?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {dept.categories.map((cat) => (
                      <CategoryBadge key={cat} category={cat} />
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 text-center">
                  <div>
                    <p className="text-lg font-bold text-slate-900 tabular-nums">
                      {dept.officerCount || 0}
                    </p>
                    <p className="text-[11px] text-slate-500">Officers</p>
                  </div>
                  <div>
                    <p className="text-lg font-bold text-amber-700 tabular-nums">
                      {dept.grievanceCounts?.active || 0}
                    </p>
                    <p className="text-[11px] text-slate-500">Active Cases</p>
                  </div>
                  <div>
                    <p className="text-lg font-bold text-emerald-700 tabular-nums">
                      {dept.grievanceCounts?.resolved || 0}
                    </p>
                    <p className="text-[11px] text-slate-500">Resolved</p>
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setToggleTarget(dept)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md border ${
                    dept.isActive
                      ? "text-rose-700 bg-rose-50 border-rose-200 hover:bg-rose-100"
                      : "text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100"
                  }`}
                >
                  {dept.isActive ? "Deactivate" : "Activate"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Department Modal */}
      <ConfirmModal
        open={createOpen}
        title="Create Department"
        description="Add a government department to route grievances and assign officers."
        confirmLabel="Create Department"
        loading={submitting}
        onCancel={() => setCreateOpen(false)}
        onConfirm={handleCreate}
      >
        <div className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Department Name *
            </label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="e.g. Scholarship Department"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Department Code *
            </label>
            <input
              type="text"
              value={form.code}
              onChange={(e) => setForm((p) => ({ ...p, code: e.target.value }))}
              placeholder="e.g. SCHOL"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg uppercase"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Description
            </label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Brief mandate of the department..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Handled Grievance Categories
            </label>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((cat) => {
                const selected = form.categories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => toggleCategory(cat)}
                    className={`px-3 py-1 rounded-md text-xs font-semibold border transition ${
                      selected
                        ? "bg-blue-600 text-white border-blue-600"
                        : "bg-white text-slate-600 border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </ConfirmModal>

      <ConfirmModal
        open={Boolean(toggleTarget)}
        title={toggleTarget?.isActive ? "Deactivate Department?" : "Activate Department?"}
        description={
          toggleTarget?.isActive
            ? `Deactivating ${toggleTarget?.name} prevents new assignments to it while preserving historical records.`
            : `Re-enable ${toggleTarget?.name} for grievance routing and officer assignment.`
        }
        confirmLabel={toggleTarget?.isActive ? "Deactivate" : "Activate"}
        confirmVariant={toggleTarget?.isActive ? "danger" : "primary"}
        loading={submitting}
        onCancel={() => setToggleTarget(null)}
        onConfirm={handleToggleActive}
      />

      <ToastContainer toasts={toast.toasts} onDismiss={toast.dismiss} />
    </div>
  );
};

export default AdminDepartments;
