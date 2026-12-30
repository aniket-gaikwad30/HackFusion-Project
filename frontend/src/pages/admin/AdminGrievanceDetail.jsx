import { useEffect, useState, useCallback } from "react";
import { Link, useParams } from "react-router-dom";
import adminService from "../../services/adminService";
import { Icons } from "../../components/admin/AdminIcons";
import {
  StatusBadge,
  PriorityBadge,
  CategoryBadge,
  LoadingSpinner,
  ConfirmModal,
  ToastContainer,
} from "../../components/admin/AdminUI";
import { formatDate, formatStatus } from "../../components/admin/formatters";
import { useToast } from "../../components/admin/useToast";
import GrievanceExtensionsSection from "../../components/admin/GrievanceExtensionsSection";

const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"];

const AdminGrievanceDetail = () => {
  const { id } = useParams();
  const toast = useToast();

  const [grievance, setGrievance] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [officers, setOfficers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionLoading, setActionLoading] = useState(false);

  // Assignment state
  const [departmentId, setDepartmentId] = useState("");
  const [officerId, setOfficerId] = useState("");
  const [priority, setPriority] = useState("MEDIUM");

  // Internal note state
  const [noteText, setNoteText] = useState("");

  // Modal state: { type: 'ACCEPT' | 'REJECT' | 'RESOLVE' | 'ESCALATE' | 'STATUS', targetStatus?: string }
  const [modal, setModal] = useState(null);
  const [modalReason, setModalReason] = useState("");
  const [selectedNextStatus, setSelectedNextStatus] = useState("");

  const [refreshKey, setRefreshKey] = useState(0);

  const loadData = useCallback(() => {
    setLoading(true);
    setError("");
    setRefreshKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      adminService.getGrievanceById(id),
      adminService.getDepartments(),
      adminService.getOfficers(),
    ])
      .then(([detailRes, deptRes, offRes]) => {
        if (!active) return;
        const g = detailRes.grievance;
        setGrievance(g);
        setDepartmentId(g.assignedDepartment?._id || "");
        setOfficerId(g.assignedOfficer?._id || "");
        setPriority(g.priority || "MEDIUM");
        setSelectedNextStatus(g.allowedNextStatuses?.[0] || "");
        setDepartments(deptRes.departments || []);
        setOfficers(offRes.officers || []);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err.response?.data?.message || "Failed to load grievance details.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, refreshKey]);

  const activeOfficers = officers.filter((o) => {
    if (!o.isActive) return false;
    if (!departmentId) return true;
    return !o.department || o.department._id === departmentId;
  });

  const handleAssign = async () => {
    setActionLoading(true);
    try {
      await adminService.assignGrievance(id, {
        departmentId: departmentId || null,
        officerId: officerId || null,
      });
      toast.success("Assignment updated successfully.");
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to update assignment.");
    } finally {
      setActionLoading(false);
    }
  };

  const handlePriorityUpdate = async () => {
    if (!priority || priority === grievance.priority) return;
    setActionLoading(true);
    try {
      await adminService.updatePriority(id, { priority });
      toast.success(`Priority updated to ${priority}.`);
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to update priority.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    setActionLoading(true);
    try {
      await adminService.addNote(id, noteText.trim());
      setNoteText("");
      toast.success("Internal note added.");
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to add note.");
    } finally {
      setActionLoading(false);
    }
  };

  const openModal = (type, targetStatus = "") => {
    setModalReason("");
    setModal({ type, targetStatus });
  };

  const handleModalConfirm = async () => {
    if (!modal) return;

    const reasonRequired =
      modal.type === "REJECT" ||
      modal.type === "RESOLVE" ||
      modal.type === "ESCALATE" ||
      (modal.type === "STATUS" &&
        ["REJECTED", "RESOLVED", "ESCALATED"].includes(modal.targetStatus)) ||
      (["RESOLVED", "REJECTED"].includes(grievance.status) && modal.type === "STATUS");

    if (reasonRequired && !modalReason.trim()) {
      toast.error("Please provide the required reason or description.");
      return;
    }

    setActionLoading(true);
    try {
      if (modal.type === "ACCEPT") {
        await adminService.updateStatus(id, {
          status: "PENDING",
          note: modalReason.trim() || "Grievance accepted by administrator",
        });
        toast.success("Grievance accepted and queued.");
      } else if (modal.type === "REJECT") {
        await adminService.updateStatus(id, {
          status: "REJECTED",
          reason: modalReason.trim(),
        });
        toast.success("Grievance rejected.");
      } else if (modal.type === "RESOLVE") {
        await adminService.updateStatus(id, {
          status: "RESOLVED",
          resolution: modalReason.trim(),
        });
        toast.success("Grievance marked as resolved.");
      } else if (modal.type === "ESCALATE") {
        await adminService.escalateGrievance(id, {
          reason: modalReason.trim(),
        });
        toast.success("Grievance escalated.");
      } else if (modal.type === "STATUS") {
        await adminService.updateStatus(id, {
          status: modal.targetStatus,
          note: modalReason.trim(),
          reason: modal.targetStatus === "REJECTED" || modal.targetStatus === "ESCALATED"
            ? modalReason.trim()
            : undefined,
          resolution: modal.targetStatus === "RESOLVED" ? modalReason.trim() : undefined,
        });
        toast.success(`Status updated to ${formatStatus(modal.targetStatus)}.`);
      }

      setModal(null);
      setModalReason("");
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || "Action failed.");
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return <LoadingSpinner label="Loading grievance details..." />;
  }

  if (error || !grievance) {
    return (
      <div className="bg-white rounded-xl border border-rose-200 p-8 text-center">
        <p className="text-sm font-medium text-rose-700">{error || "Grievance not found."}</p>
        <Link
          to="/admin/grievances"
          className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg"
        >
          <Icons.arrowLeft className="w-4 h-4" />
          Back to Grievances
        </Link>
      </div>
    );
  }

  const evidence = Array.isArray(grievance.evidence) ? grievance.evidence : [];
  const hasAiMetadata =
    grievance.aiMetadata?.confidence !== null &&
    grievance.aiMetadata?.confidence !== undefined;

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Link
            to="/admin/grievances"
            className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 shrink-0"
            aria-label="Back to grievances list"
          >
            <Icons.arrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold font-mono text-slate-900">
                {grievance.referenceNumber}
              </h2>
              <StatusBadge status={grievance.status} />
              <PriorityBadge priority={grievance.priority} />
              {grievance.sensitive && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800">
                  <Icons.shield className="w-3 h-3" />
                  Sensitive
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Submitted on {formatDate(grievance.createdAt, true)} • Last updated{" "}
              {formatDate(grievance.updatedAt, true)}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 self-start sm:self-auto"
        >
          <Icons.refresh className="w-4 h-4" />
          Refresh
        </button>
      </div>

      {/* Sensitive Alert */}
      {grievance.sensitive && (
        <div className="flex items-start gap-3 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-sm">
          <Icons.shield className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Restricted / Sensitive Complaint</p>
            <p className="text-rose-800 mt-0.5">
              This complaint has been flagged as sensitive. Handle citizen details confidentially and
              restrict access to authorized officers only.
            </p>
          </div>
        </div>
      )}

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* LEFT COLUMN (2/3) */}
        <div className="xl:col-span-2 space-y-6">
          {/* A. Citizen Information */}
          <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
            <h3 className="text-sm font-semibold text-slate-900 mb-4 flex items-center gap-2">
              <Icons.users className="w-4 h-4 text-slate-500" />
              Citizen Information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-xs text-slate-500">Citizen Name</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {grievance.citizen?.name || "Unknown Citizen"}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Contact Email (Authorized View)</p>
                <p className="font-medium text-slate-800 mt-0.5">
                  {grievance.citizen?.email || "Not available"}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Reference Number</p>
                <p className="font-mono font-semibold text-slate-900 mt-0.5">
                  {grievance.referenceNumber}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Submission Date</p>
                <p className="font-medium text-slate-800 mt-0.5">
                  {formatDate(grievance.createdAt, true)}
                </p>
              </div>
            </div>
          </section>

          {/* B. Complaint Information */}
          <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Icons.fileText className="w-4 h-4 text-slate-500" />
                Complaint Information
              </h3>
              <CategoryBadge category={grievance.category} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-xs text-slate-500">Location / District</p>
                <p className="font-medium text-slate-900 mt-0.5 flex items-center gap-1.5">
                  <Icons.mapPin className="w-4 h-4 text-slate-400 shrink-0" />
                  {grievance.location || "Unspecified"}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Current Assignment</p>
                <p className="font-medium text-slate-900 mt-0.5">
                  {grievance.assignedDepartment?.name || "Unassigned Dept"} •{" "}
                  {grievance.assignedOfficer?.name || "Unassigned Officer"}
                </p>
              </div>
            </div>

            <div>
              <p className="text-xs text-slate-500 mb-1.5">Description</p>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
                {grievance.description || "No structured description stored."}
              </div>
            </div>

            {grievance.complaint && grievance.complaint !== grievance.description && (
              <div>
                <p className="text-xs text-slate-500 mb-1.5">Original Conversation Transcript</p>
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 leading-relaxed whitespace-pre-wrap max-h-48 overflow-y-auto">
                  {grievance.complaint}
                </div>
              </div>
            )}

            {/* Resolution / Rejection / Escalation banners */}
            {grievance.resolution?.summary && (
              <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-sm">
                <p className="font-semibold text-emerald-900">Resolution Summary</p>
                <p className="text-emerald-800 mt-1 whitespace-pre-wrap">
                  {grievance.resolution.summary}
                </p>
                {grievance.resolution.resolvedAt && (
                  <p className="text-xs text-emerald-700 mt-2">
                    Resolved by {grievance.resolution.resolvedBy?.name || "Administrator"} on{" "}
                    {formatDate(grievance.resolution.resolvedAt, true)}
                  </p>
                )}
              </div>
            )}

            {grievance.rejectionReason && (
              <div className="p-4 rounded-lg bg-zinc-100 border border-zinc-300 text-sm">
                <p className="font-semibold text-zinc-900">Rejection Reason</p>
                <p className="text-zinc-700 mt-1 whitespace-pre-wrap">
                  {grievance.rejectionReason}
                </p>
              </div>
            )}

            {grievance.escalation?.isEscalated && (
              <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-sm">
                <p className="font-semibold text-rose-900">
                  Escalated — Level {grievance.escalation.level || 1}
                </p>
                <p className="text-rose-800 mt-1 whitespace-pre-wrap">
                  {grievance.escalation.reason}
                </p>
                {grievance.escalation.escalatedAt && (
                  <p className="text-xs text-rose-700 mt-2">
                    Escalated by {grievance.escalation.escalatedBy?.name || "Administrator"} on{" "}
                    {formatDate(grievance.escalation.escalatedAt, true)}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* C. AI Analysis */}
          <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Icons.sparkles className="w-4 h-4 text-blue-600" />
              AI Analysis
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                <p className="text-[11px] font-medium text-slate-500">Detected Category</p>
                <p className="font-semibold text-slate-900 mt-1">
                  {formatStatus(grievance.category || "OTHER")}
                </p>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                <p className="text-[11px] font-medium text-slate-500">AI Confidence</p>
                <p className="font-semibold text-slate-900 mt-1">
                  {hasAiMetadata
                    ? `${Math.round(grievance.aiMetadata.confidence * 100)}%`
                    : "Not stored"}
                </p>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                <p className="text-[11px] font-medium text-slate-500">Sensitive Flag</p>
                <p className={`font-semibold mt-1 ${grievance.sensitive ? "text-rose-700" : "text-slate-800"}`}>
                  {grievance.sensitive ? "Yes — Restricted" : "No"}
                </p>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                <p className="text-[11px] font-medium text-slate-500">Human Review</p>
                <p className={`font-semibold mt-1 ${grievance.needsHumanReview ? "text-amber-700" : "text-slate-800"}`}>
                  {grievance.needsHumanReview ? "Recommended" : "Standard"}
                </p>
              </div>
            </div>

            {grievance.aiMetadata?.language && (
              <p className="text-xs text-slate-500">
                Detected citizen language:{" "}
                <span className="font-semibold text-slate-700">{grievance.aiMetadata.language}</span>
              </p>
            )}

            {/* Similar / Duplicate Grievances */}
            <div className="pt-3 border-t border-slate-100">
              <p className="text-xs font-semibold text-slate-700 mb-2">
                Similar / Possible Duplicate Grievances
              </p>
              {!grievance.possibleDuplicates?.length ? (
                <p className="text-xs text-slate-500">No potential duplicates flagged during intake.</p>
              ) : (
                <div className="space-y-2">
                  {grievance.possibleDuplicates.map((ref) => {
                    const matched = grievance.duplicateRecords?.find(
                      (r) => r.referenceNumber === ref
                    );
                    return (
                      <div
                        key={ref}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-50/70 border border-amber-200/80 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-amber-900">{ref}</span>
                          {matched && (
                            <>
                              <span className="text-amber-800">{matched.location}</span>
                              <StatusBadge status={matched.status} />
                            </>
                          )}
                        </div>
                        {matched && (
                          <Link
                            to={`/admin/grievances/${matched._id}`}
                            className="font-semibold text-blue-700 hover:underline"
                          >
                            View →
                          </Link>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* D. RAG Policy References */}
          <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Icons.bookOpen className="w-4 h-4 text-emerald-700" />
              RAG Policy References &amp; Evidence
            </h3>

            {evidence.length === 0 ? (
              <p className="text-sm text-slate-500">
                No policy document references were stored with this grievance.
              </p>
            ) : (
              <div className="space-y-3">
                {evidence.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        Source: {item?.metadata?.source || "Unknown policy document"}
                      </span>
                      <div className="flex items-center gap-2">
                        {item?.metadata?.type && (
                          <span className="text-[11px] px-2 py-0.5 rounded bg-slate-200 text-slate-700 font-medium">
                            {formatStatus(item.metadata.type)}
                          </span>
                        )}
                        {typeof item?.score === "number" && (
                          <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold tabular-nums">
                            Score: {(item.score * 100).toFixed(1)}%
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                      {item?.text || "No extracted content."}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Status History (Audit Log) */}
          <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
            <h3 className="text-sm font-semibold text-slate-900 mb-4 flex items-center gap-2">
              <Icons.clock className="w-4 h-4 text-slate-500" />
              Audit &amp; Status History
            </h3>

            {!grievance.statusHistory?.length ? (
              <p className="text-sm text-slate-500">
                No administrative status changes have been recorded yet.
              </p>
            ) : (
              <ol className="relative border-l border-slate-200 ml-2 space-y-5">
                {grievance.statusHistory.map((entry, idx) => (
                  <li key={entry._id || idx} className="pl-5 relative">
                    <span className="absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full bg-blue-600 ring-4 ring-white" />
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-900">
                        {formatStatus(entry.previousStatus)} → {formatStatus(entry.newStatus)}
                      </span>
                      <span className="text-slate-400">•</span>
                      <span className="text-slate-600">
                        {entry.changedByName} ({entry.changedByRole})
                      </span>
                      <span className="text-slate-400">•</span>
                      <span className="text-slate-500">{formatDate(entry.timestamp, true)}</span>
                    </div>
                    {entry.note && (
                      <p className="text-xs text-slate-600 mt-1 whitespace-pre-wrap">
                        {entry.note}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN (1/3): ADMINISTRATIVE ACTIONS */}
        <div className="space-y-6">
          {/* Quick Actions */}
          <section className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Administrative Actions</h3>

            <div className="grid grid-cols-1 gap-2">
              {["SUBMITTED", "HUMAN_REVIEW"].includes(grievance.status) && (
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => openModal("ACCEPT")}
                  className="w-full px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
                >
                  Accept Grievance
                </button>
              )}

              {grievance.allowedNextStatuses?.includes("RESOLVED") && (
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => openModal("RESOLVE")}
                  className="w-full px-4 py-2 text-sm font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50"
                >
                  Mark as Resolved
                </button>
              )}

              {!["RESOLVED", "REJECTED"].includes(grievance.status) && (
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => openModal("ESCALATE")}
                  className="w-full px-4 py-2 text-sm font-semibold text-amber-900 bg-amber-100 border border-amber-300 rounded-lg hover:bg-amber-200 disabled:opacity-50"
                >
                  Escalate Grievance
                </button>
              )}

              {grievance.allowedNextStatuses?.includes("REJECTED") && (
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => openModal("REJECT")}
                  className="w-full px-4 py-2 text-sm font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 disabled:opacity-50"
                >
                  Reject Grievance
                </button>
              )}
            </div>

            {/* Change Status Select */}
            {grievance.allowedNextStatuses?.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <label className="block text-xs font-medium text-slate-600">
                  Change Status
                </label>
                <div className="flex gap-2">
                  <select
                    value={selectedNextStatus}
                    onChange={(e) => setSelectedNextStatus(e.target.value)}
                    className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {grievance.allowedNextStatuses.map((s) => (
                      <option key={s} value={s}>{formatStatus(s)}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!selectedNextStatus || actionLoading}
                    onClick={() => openModal("STATUS", selectedNextStatus)}
                    className="px-3.5 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                  >
                    Update
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Priority Control */}
          <section className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Priority Level</h3>
            <div className="flex gap-2">
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
              <button
                type="button"
                disabled={actionLoading || priority === grievance.priority}
                onClick={handlePriorityUpdate}
                className="px-3.5 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
              >
                Save
              </button>
            </div>
          </section>

          {/* Department & Officer Assignment */}
          <section className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Assignment</h3>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Department
              </label>
              <select
                value={departmentId}
                onChange={(e) => {
                  setDepartmentId(e.target.value);
                  setOfficerId("");
                }}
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

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Assigned Officer
              </label>
              <select
                value={officerId}
                onChange={(e) => setOfficerId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Unassigned</option>
                {activeOfficers.map((o) => (
                  <option key={o._id} value={o._id}>
                    {o.name} ({o.grievanceCounts?.active || 0} active)
                  </option>
                ))}
              </select>
              {activeOfficers.length === 0 && (
                <p className="text-[11px] text-slate-400 mt-1">
                  No active officers found for the selected department.
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={actionLoading}
              onClick={handleAssign}
              className="w-full px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
            >
              Save Assignment
            </button>
          </section>

          {/* Internal Notes */}
          <section className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">Internal Notes</h3>

            <form onSubmit={handleAddNote} className="space-y-2">
              <textarea
                rows={3}
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Add an internal administrative note (not visible to citizens)..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
              />
              <button
                type="submit"
                disabled={actionLoading || !noteText.trim()}
                className="w-full px-4 py-2 text-sm font-medium text-slate-800 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 disabled:opacity-50"
              >
                Add Note
              </button>
            </form>

            <div className="space-y-2.5 max-h-72 overflow-y-auto">
              {!grievance.internalNotes?.length ? (
                <p className="text-xs text-slate-400">No internal notes recorded.</p>
              ) : (
                grievance.internalNotes.map((n, idx) => (
                  <div
                    key={n._id || idx}
                    className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1"
                  >
                    <p className="text-slate-800 whitespace-pre-wrap">{n.note}</p>
                    <p className="text-slate-500">
                      {n.authorName} • {formatDate(n.createdAt, true)}
                    </p>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>

      <GrievanceExtensionsSection grievance={grievance} onRefresh={loadData} />

      {/* Confirmation Modal */}
      <ConfirmModal
        open={Boolean(modal)}
        title={
          modal?.type === "ACCEPT"
            ? "Accept Grievance"
            : modal?.type === "REJECT"
              ? "Reject Grievance"
              : modal?.type === "RESOLVE"
                ? "Resolve Grievance"
                : modal?.type === "ESCALATE"
                  ? "Escalate Grievance"
                  : `Change Status to ${formatStatus(modal?.targetStatus)}`
        }
        description={
          modal?.type === "REJECT"
            ? "This will reject the citizen's grievance. A clear rejection reason is mandatory."
            : modal?.type === "RESOLVE"
              ? "Provide a concise resolution summary describing how the grievance was addressed."
              : modal?.type === "ESCALATE"
                ? "Escalate this case to higher priority review. A reason is mandatory."
                : modal?.type === "ACCEPT"
                  ? "Move this grievance into the pending queue for department assignment and action."
                  : "Record this status transition in the grievance audit log."
        }
        confirmLabel={
          modal?.type === "REJECT"
            ? "Confirm Rejection"
            : modal?.type === "RESOLVE"
              ? "Confirm Resolution"
              : modal?.type === "ESCALATE"
                ? "Confirm Escalation"
                : "Confirm Update"
        }
        confirmVariant={modal?.type === "REJECT" ? "danger" : "primary"}
        loading={actionLoading}
        onCancel={() => setModal(null)}
        onConfirm={handleModalConfirm}
      >
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            {modal?.type === "REJECT"
              ? "Rejection Reason *"
              : modal?.type === "RESOLVE"
                ? "Resolution Description *"
                : modal?.type === "ESCALATE"
                  ? "Escalation Reason *"
                  : ["REJECTED", "RESOLVED", "ESCALATED"].includes(modal?.targetStatus) ||
                      ["RESOLVED", "REJECTED"].includes(grievance.status)
                    ? "Reason / Note *"
                    : "Optional Note"}
          </label>
          <textarea
            rows={4}
            value={modalReason}
            onChange={(e) => setModalReason(e.target.value)}
            placeholder="Enter details for the audit record..."
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </ConfirmModal>

      <ToastContainer toasts={toast.toasts} onDismiss={toast.dismiss} />
    </div>
  );
};

export default AdminGrievanceDetail;
