import { useEffect, useState, useCallback } from "react";
import adminService from "../../services/adminService";
import { Icons } from "../../components/admin/AdminIcons";
import {
  LoadingSpinner,
  EmptyState,
  ConfirmModal,
  ToastContainer,
} from "../../components/admin/AdminUI";
import { formatDate } from "../../components/admin/formatters";
import { useToast } from "../../components/admin/useToast";

const AdminOfficers = () => {
  const toast = useToast();

  const [officers, setOfficers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Create officer modal
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    departmentId: "",
  });

  // Confirm status toggle modal
  const [toggleTarget, setToggleTarget] = useState(null);

  const [refreshKey, setRefreshKey] = useState(0);

  const loadData = useCallback(() => {
    setLoading(true);
    setError("");
    setRefreshKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      adminService.getOfficers(),
      adminService.getDepartments(),
    ])
      .then(([offRes, deptRes]) => {
        if (!active) return;
        setOfficers(offRes.officers || []);
        setDepartments(deptRes.departments || []);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err.response?.data?.message || "Failed to load officers.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  const handleCreate = async () => {
    if (!form.name.trim() || !form.email.trim() || form.password.length < 8) {
      toast.error("Provide a name, email, and password (min 8 characters).");
      return;
    }

    setSubmitting(true);
    try {
      await adminService.createOfficer({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        departmentId: form.departmentId || null,
      });
      toast.success("Officer account created successfully.");
      setCreateOpen(false);
      setForm({ name: "", email: "", password: "", departmentId: "" });
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to create officer.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDepartmentChange = async (officerId, departmentId) => {
    try {
      await adminService.updateOfficer(officerId, {
        departmentId: departmentId || null,
      });
      toast.success("Officer department updated.");
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to update department.");
    }
  };

  const handleToggleActive = async () => {
    if (!toggleTarget) return;
    setSubmitting(true);
    try {
      const nextActive = !toggleTarget.isActive;
      await adminService.updateOfficer(toggleTarget._id, { isActive: nextActive });
      toast.success(
        nextActive ? "Officer account activated." : "Officer account deactivated."
      );
      setToggleTarget(null);
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to update officer status.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Officer Management</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Create department officers securely, assign departments, and monitor workload.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadData}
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
            Add Officer
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <LoadingSpinner label="Loading officers..." />
        ) : error ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-rose-700">{error}</p>
            <button
              type="button"
              onClick={loadData}
              className="mt-3 px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg"
            >
              Retry
            </button>
          </div>
        ) : officers.length === 0 ? (
          <EmptyState
            icon={<Icons.userCheck className="w-6 h-6" />}
            title="No officers registered yet"
            description="Create officer accounts to delegate grievances to specific government departments."
            action={
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
              >
                <Icons.plus className="w-4 h-4" />
                Create First Officer
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3.5 font-semibold">Officer</th>
                  <th className="px-6 py-3.5 font-semibold">Department</th>
                  <th className="px-6 py-3.5 font-semibold">Assigned Cases</th>
                  <th className="px-6 py-3.5 font-semibold">Active</th>
                  <th className="px-6 py-3.5 font-semibold">Resolved</th>
                  <th className="px-6 py-3.5 font-semibold">Account Status</th>
                  <th className="px-6 py-3.5 font-semibold">Joined</th>
                  <th className="px-6 py-3.5 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {officers.map((officer) => (
                  <tr key={officer._id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <p className="font-semibold text-slate-900">{officer.name}</p>
                      <p className="text-xs text-slate-500">{officer.email}</p>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <select
                        aria-label={`Department for ${officer.name}`}
                        value={officer.department?._id || ""}
                        onChange={(e) => handleDepartmentChange(officer._id, e.target.value)}
                        className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white max-w-[200px]"
                      >
                        <option value="">Unassigned</option>
                        {departments
                          .filter((d) => d.isActive)
                          .map((d) => (
                            <option key={d._id} value={d._id}>
                              {d.name}
                            </option>
                          ))}
                      </select>
                    </td>
                    <td className="px-6 py-4 font-semibold text-slate-900 tabular-nums">
                      {officer.grievanceCounts?.total || 0}
                    </td>
                    <td className="px-6 py-4 text-amber-700 font-medium tabular-nums">
                      {officer.grievanceCounts?.active || 0}
                    </td>
                    <td className="px-6 py-4 text-emerald-700 font-medium tabular-nums">
                      {officer.grievanceCounts?.resolved || 0}
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          officer.isActive
                            ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200"
                            : "bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200"
                        }`}
                      >
                        {officer.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-xs text-slate-500 whitespace-nowrap">
                      {formatDate(officer.createdAt)}
                    </td>
                    <td className="px-6 py-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setToggleTarget(officer)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md border ${
                          officer.isActive
                            ? "text-rose-700 bg-rose-50 border-rose-200 hover:bg-rose-100"
                            : "text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100"
                        }`}
                      >
                        {officer.isActive ? "Deactivate" : "Activate"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Officer Modal */}
      <ConfirmModal
        open={createOpen}
        title="Create Officer Account"
        description="New accounts are created strictly with the OFFICER role and no admin privileges."
        confirmLabel="Create Officer"
        loading={submitting}
        onCancel={() => setCreateOpen(false)}
        onConfirm={handleCreate}
      >
        <div className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="e.g. Rajesh Kulkarni"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Official Email *</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
              placeholder="officer@gov.in"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Temporary Password * (min 8 chars)
            </label>
            <input
              type="password"
              value={form.password}
              onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
              placeholder="Minimum 8 characters"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Assign Department
            </label>
            <select
              value={form.departmentId}
              onChange={(e) => setForm((p) => ({ ...p, departmentId: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Unassigned</option>
              {departments
                .filter((d) => d.isActive)
                .map((d) => (
                  <option key={d._id} value={d._id}>
                    {d.name} ({d.code})
                  </option>
                ))}
            </select>
          </div>
        </div>
      </ConfirmModal>

      {/* Deactivate / Activate Modal */}
      <ConfirmModal
        open={Boolean(toggleTarget)}
        title={
          toggleTarget?.isActive ? "Deactivate Officer Account?" : "Activate Officer Account?"
        }
        description={
          toggleTarget?.isActive
            ? `${toggleTarget?.name} will be unable to log in until reactivated. Existing grievance history is preserved.`
            : `${toggleTarget?.name} will regain access to their officer account.`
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

export default AdminOfficers;
