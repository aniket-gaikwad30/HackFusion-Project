
import { useState, useEffect, useCallback } from "react";
import { extensionsService } from "../services/extensionsService";
import {
  loadOfflineQueue,
  saveOfflineItem,
  removeOfflineItem,
} from "../services/offlineQueue";

const makeClientRequestId = () =>
  "REQ-" +
  Date.now().toString(36) +
  "-" +
  Math.random().toString(36).slice(2, 7);

export default function CitizenCasesPanel() {
  const [policy, setPolicy] = useState(null);
  const [grievances, setGrievances] = useState([]);
  const [drafts, setDrafts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const [selectedCategoryId, setSelectedCategoryId] = useState("C001");
  const [taluka, setTaluka] = useState("Nanded");
  const [location, setLocation] = useState("Shivaji Nagar, Nanded");
  const [description, setDescription] = useState("");
  const [customFields, setCustomFields] = useState({});
  const [activeDraftId, setActiveDraftId] = useState(null);
  const [simulateOffline, setSimulateOffline] = useState(
    () => typeof navigator !== "undefined" && navigator.onLine === false
  );

  const [pendingQueue, setPendingQueue] = useState([]);

  const [missingAnswers, setMissingAnswers] = useState({});
  const [disputeReasons, setDisputeReasons] = useState({});
  const [disputeEvidence, setDisputeEvidence] = useState({});
  const [expandedTimelines, setExpandedTimelines] = useState({});
  const [publicTrace, setPublicTrace] = useState(null);

  // Load all citizen data
  const loadAll = useCallback(async () => {
    try {
      const [pol, mine, dr, queued] = await Promise.all([
        extensionsService.getActivePolicy(),
        extensionsService.getMyGrievances(),
        extensionsService.getMyDrafts(),
        loadOfflineQueue(),
      ]);

      setPolicy(pol);
      setGrievances(Array.isArray(mine) ? mine : []);
      setDrafts(Array.isArray(dr) ? dr : []);
      setPendingQueue(Array.isArray(queued) ? queued : []);
    } catch (err) {
      console.error("Failed to load citizen panel:", err);
      setFeedback({
        type: "error",
        text:
          err.response?.data?.message ||
          "Failed to load citizen data. Please refresh.",
      });
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [pol, mine, dr, queued] = await Promise.all([
          extensionsService.getActivePolicy(),
          extensionsService.getMyGrievances(),
          extensionsService.getMyDrafts(),
          loadOfflineQueue(),
        ]);
        if (!cancelled) {
          setPolicy(pol);
          setGrievances(Array.isArray(mine) ? mine : []);
          setDrafts(Array.isArray(dr) ? dr : []);
          setPendingQueue(Array.isArray(queued) ? queued : []);
        }
      } catch (err) {
        console.error("Failed to load citizen panel:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-sync offline queue when network reconnects
  useEffect(() => {
    const handleOnline = async () => {
      setSimulateOffline(false);
      const queued = await loadOfflineQueue();
      if (!queued.length) return;
      for (const item of queued) {
        try {
          await extensionsService.submitIdempotent(item);
          await removeOfflineItem(item.clientRequestId);
        } catch {
          // Keep in IndexedDB if still failing
        }
      }
      const remaining = await loadOfflineQueue();
      setPendingQueue(remaining);
      loadAll();
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [loadAll]);

  // Active category
  const activeCategory = policy?.categories?.find(
    (c) => c.category_id === selectedCategoryId
  );

  // Dynamic required fields
  const requiredFieldDefs = (activeCategory?.required_fields || [])
    .map((fid) =>
      policy?.fields?.find((f) => f.field_id === fid)
    )
    .filter(Boolean);

  // Submit grievance or draft
  const handleSubmit = async (isDraft = false) => {
    if (loading) return;

    if (!description.trim()) {
      setFeedback({
        type: "error",
        text: "Please enter a complaint description.",
      });
      return;
    }

    // Validate dynamic required fields
    if (!isDraft) {
      const missing = requiredFieldDefs.filter(
        (field) => !String(customFields[field.field_id] || "").trim()
      );

      if (missing.length > 0) {
        setFeedback({
          type: "error",
          text: `Please complete required fields: ${missing
            .map((f) => f.prompt)
            .join(", ")}`,
        });
        return;
      }
    }

    const clientRequestId = makeClientRequestId();

    const payload = {
      clientRequestId,
      categoryId: selectedCategoryId,
      category: activeCategory?.category || "OTHER",
      taluka,
      location,
      description: description.trim(),
      complaint: description.trim(),
      customFields,
      isDraft,
      draftId: activeDraftId,
    };

    if ((simulateOffline || !navigator.onLine) && !isDraft) {
      await saveOfflineItem(payload);
      setPendingQueue((prev) => [...prev, payload]);

      setFeedback({
        type: "warning",
        text: `Connection dropped. Submission saved in IndexedDB. Request ID: ${clientRequestId}`,
      });

      return;
    }

    setLoading(true);
    setFeedback(null);

    try {
      const res = await extensionsService.submitIdempotent(payload);

      setFeedback({
        type: "success",
        text: isDraft
          ? `Draft saved successfully (${res?.grievance?.referenceNumber || "Saved"}).`
          : `Grievance submitted successfully: ${
              res?.grievance?.referenceNumber || "Submitted"
            }.`,
      });

      setDescription("");
      setCustomFields({});
      setActiveDraftId(null);

      await loadAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err.response?.data?.message ||
          err.message ||
          "Submission failed.",
      });
    } finally {
      setLoading(false);
    }
  };

  // Retry offline submission
  const retryPendingItem = async (item) => {
    if (loading) return;

    if (simulateOffline) {
      setFeedback({
        type: "error",
        text: "Still offline! Turn off Simulate Offline before retrying.",
      });
      return;
    }

    setLoading(true);

    try {
      const res = await extensionsService.submitIdempotent(item);

      setFeedback({
        type: "success",
        text: res?.deduplicated
          ? `Existing grievance matched: ${res.grievance?.referenceNumber}. No duplicate created.`
          : `Successfully submitted: ${res.grievance?.referenceNumber}.`,
      });

      await removeOfflineItem(item.clientRequestId);
      setPendingQueue((prev) =>
        prev.filter(
          (q) => q.clientRequestId !== item.clientRequestId
        )
      );

      await loadAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err.response?.data?.message ||
          err.message ||
          "Retry failed.",
      });
    } finally {
      setLoading(false);
    }
  };

  // Resume saved draft
  const resumeDraft = (draft) => {
    setActiveDraftId(draft._id);

    if (draft.categoryId) {
      setSelectedCategoryId(draft.categoryId);
    }

    if (draft.taluka) {
      setTaluka(draft.taluka);
    }

    if (draft.location) {
      setLocation(draft.location);
    }

    setDescription(draft.description || draft.complaint || "");
    setCustomFields(draft.customFields || {});

    setFeedback({
      type: "info",
      text: `Resumed draft ${draft.referenceNumber}.`,
    });
  };

  // Submit missing details
  const handleMissingSubmit = async (grievanceId) => {
    if (loading) return;

    const answers = missingAnswers[grievanceId] || {};

    if (
      Object.keys(answers).length === 0 ||
      Object.values(answers).some((value) => !String(value).trim())
    ) {
      setFeedback({
        type: "error",
        text: "Please complete all missing details.",
      });
      return;
    }

    setLoading(true);

    try {
      await extensionsService.submitMissingFields(
        grievanceId,
        answers
      );

      setFeedback({
        type: "success",
        text: "Missing details submitted successfully.",
      });

      setMissingAnswers((prev) => ({
        ...prev,
        [grievanceId]: {},
      }));

      await loadAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err.response?.data?.message ||
          err.message ||
          "Failed to submit missing details.",
      });
    } finally {
      setLoading(false);
    }
  };

  // Dispute resolved grievance
  const handleDispute = async (grievanceId) => {
    if (loading) return;

    const reason =
      disputeReasons[grievanceId]?.trim() ||
      "Problem still persists after repair";
    const evidenceNote = String(disputeEvidence[grievanceId] || "").trim();
    const supportingEvidence = evidenceNote ? [evidenceNote] : [];

    setLoading(true);

    try {
      const updated = await extensionsService.disputeGrievance(
        grievanceId,
        reason,
        supportingEvidence
      );

      setFeedback({
        type: "success",
        text: `Case ${updated.referenceNumber} reopened successfully.`,
      });

      await loadAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err.response?.data?.message ||
          err.message ||
          "Failed to reopen grievance.",
      });
    } finally {
      setLoading(false);
    }
  };

  // Public trace
  const openPublicTrace = async (grievanceId) => {
    try {
      setLoading(true);

      const trace = await extensionsService.getPublicTrace(
        grievanceId
      );

      setPublicTrace(trace);
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err.response?.data?.message ||
          err.message ||
          "Unable to fetch public trace.",
      });
    } finally {
      setLoading(false);
    }
  };

  const feedbackStyles = {
    error: "bg-red-50 text-red-800 border border-red-200",
    warning: "bg-amber-50 text-amber-800 border border-amber-200",
    success: "bg-emerald-50 text-emerald-800 border border-emerald-200",
    info: "bg-blue-50 text-blue-800 border border-blue-200",
  };

  return (
    <div className="mt-10 space-y-8">

     

      {/* Feedback */}
      {feedback && (
        <div
          role="alert"
          className={`p-4 rounded-xl text-sm font-medium ${
            feedbackStyles[feedback.type] || feedbackStyles.info
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Offline Queue */}
      {pendingQueue.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 p-5 rounded-xl space-y-3">
          <h3 className="font-bold text-amber-900">
            Pending Offline Submissions ({pendingQueue.length})
          </h3>

          {pendingQueue.map((item) => (
            <div
              key={item.clientRequestId}
              className="bg-white p-3 rounded-lg border border-amber-200 flex flex-wrap items-center justify-between gap-4"
            >
              <div className="text-sm min-w-0">
                <p className="font-semibold text-slate-800 break-words">
                  {item.description}
                </p>

                <p className="text-xs text-slate-500 font-mono">
                  Request ID: {item.clientRequestId}
                </p>
              </div>

              <button
                onClick={() => retryPendingItem(item)}
                disabled={loading || simulateOffline}
                className="px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
              >
                Retry Submit
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Dynamic Grievance Form */}
      <div className="bg-white p-6 rounded-xl shadow space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h3 className="text-lg font-bold text-slate-900">
            {activeDraftId
              ? "Resume Unfinished Report"
              : "File a Grievance (Live Schema)"}
          </h3>

          {activeCategory && (
            <span className="text-xs bg-blue-50 text-blue-700 px-3 py-1 rounded-full font-medium">
              Dept: {activeCategory.responsible_department} · SLA:{" "}
              {activeCategory.sla_days}d
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">

          {/* Category */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Category
            </label>

            <select
              value={selectedCategoryId}
              onChange={(e) => setSelectedCategoryId(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            >
              {(policy?.categories || []).map((c) => (
                <option key={c.category_id} value={c.category_id}>
                  {c.category_id} — {c.subcategory} (
                  {c.responsible_department})
                </option>
              ))}
            </select>
          </div>

          {/* Taluka */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Taluka
            </label>

            <select
              value={taluka}
              onChange={(e) => setTaluka(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            >
              {[
                "Nanded",
                "Ardhapur",
                "Mudkhed",
                "Bhokar",
                "Loha",
                "Degloor",
              ].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          {/* Location */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Location / Locality
            </label>

            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              placeholder="e.g. Vazirabad, Nanded"
            />
          </div>
        </div>

        {/* Description */}
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Complaint Description
          </label>

          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            placeholder="Describe your grievance..."
          />
        </div>

        {/* Dynamic Required Fields */}
        {requiredFieldDefs.length > 0 && (
          <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Required Questions ({policy?.activeVersion})
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {requiredFieldDefs.map((f) => (
                <div key={f.field_id}>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {f.prompt} ({f.field_id})
                  </label>

                  <input
                    type="text"
                    value={customFields[f.field_id] || ""}
                    onChange={(e) =>
                      setCustomFields((prev) => ({
                        ...prev,
                        [f.field_id]: e.target.value,
                      }))
                    }
                    placeholder={f.constraint || `Enter ${f.field_id}`}
                    className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm bg-white"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="flex flex-wrap gap-3">
          <button
            onClick={() => handleSubmit(false)}
            disabled={loading}
            className="px-5 py-2 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? "Processing..." : "Submit Grievance"}
          </button>

          <button
            onClick={() => handleSubmit(true)}
            disabled={loading}
            className="px-5 py-2 bg-slate-200 text-slate-800 text-sm font-semibold rounded-lg hover:bg-slate-300 disabled:opacity-50"
          >
            Save Unfinished Draft
          </button>
        </div>
      </div>

      {/* Saved Drafts */}
      {drafts.length > 0 && (
        <div className="bg-white p-6 rounded-xl shadow space-y-3">
          <h3 className="text-lg font-bold text-slate-900">
            Saved Unfinished Drafts ({drafts.length})
          </h3>

          {drafts.map((d) => (
            <div
              key={d._id}
              className="p-3 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-4"
            >
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  {d.referenceNumber} —{" "}
                  {d.description || d.complaint}
                </p>

                <p className="text-xs text-slate-500">
                  {d.location} · Saved{" "}
                  {d.updatedAt
                    ? new Date(d.updatedAt).toLocaleString()
                    : "Recently"}
                </p>
              </div>

              <button
                onClick={() => resumeDraft(d)}
                className="px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700"
              >
                Resume
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Submitted Grievances */}
      <div className="bg-white p-6 rounded-xl shadow space-y-4">
        <h3 className="text-lg font-bold text-slate-900">
          My Grievances ({grievances.length})
        </h3>

        {grievances.length === 0 ? (
          <p className="text-sm text-slate-500">
            No submitted grievances yet.
          </p>
        ) : (
          <div className="space-y-4">
            {grievances.map((g) => (
              <div
                key={g._id}
                className="border border-slate-200 rounded-xl p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-slate-900">
                        {g.referenceNumber}
                      </span>

                      <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold bg-blue-100 text-blue-800">
                        {g.status}
                      </span>

                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
                        Policy {g.policyVersion || "V1"}
                      </span>

                      <span
                        className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${
                          g.priority === "URGENT"
                            ? "bg-rose-100 text-rose-800"
                            : g.priority === "HIGH"
                              ? "bg-orange-100 text-orange-800"
                              : g.priority === "LOW"
                                ? "bg-slate-100 text-slate-600"
                                : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {g.priority || "MEDIUM"} Urgency
                      </span>

                      {g.escalation?.level > 0 && (
                        <span className="text-xs px-2.5 py-0.5 rounded-full bg-red-100 text-red-700 font-semibold">
                          Escalated L{g.escalation.level} (
                          {g.escalation.ownerRole})
                        </span>
                      )}

                      {g.escalation?.needsHumanIntervention && (
                        <span className="text-xs px-2.5 py-0.5 rounded-full bg-rose-600 text-white font-semibold">
                          Human Intervention Required
                        </span>
                      )}

                      {g.dueAt && !["RESOLVED", "CLOSED", "REJECTED"].includes(g.status) && (
                        <span
                          className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${
                            policy?.simulatedNow &&
                            new Date(policy.simulatedNow).getTime() > new Date(g.dueAt).getTime()
                              ? "bg-rose-100 text-rose-800"
                              : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {policy?.simulatedNow &&
                          new Date(policy.simulatedNow).getTime() > new Date(g.dueAt).getTime()
                            ? "SLA Overdue"
                            : "SLA On Track"}
                        </span>
                      )}

                      {g.securityAuditLogs?.length > 0 && (
                        <span className="text-xs px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800 font-semibold">
                          {g.securityAuditLogs.length} Injection(s) Blocked
                        </span>
                      )}
                    </div>

                    <p className="text-sm text-slate-800 mt-2 font-medium">
                      {g.description}
                    </p>

                    <p className="text-xs text-slate-500 mt-1">
                      Dept:{" "}
                      <span className="font-semibold">
                        {g.assignedDepartmentName || "Pending"}
                      </span>
                      {g.assignedOfficer?.name && (
                        <>
                          {" · "}Officer:{" "}
                          <span className="font-semibold">
                            {g.assignedOfficer.name}
                          </span>
                        </>
                      )}
                      {" · "}SLA:{" "}
                      <span className="font-semibold">
                        {g.slaDays || 5} days
                      </span>

                      {g.dueAt && (
                        <>
                          {" · "}Due:{" "}
                          <span className="font-semibold">
                            {new Date(g.dueAt).toLocaleDateString()}
                          </span>
                        </>
                      )}

                      {" · "}Location: {g.location}
                    </p>
                  </div>

                  <button
                    onClick={() => openPublicTrace(g._id)}
                    disabled={loading}
                    className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                  >
                    Public-Safe Trace
                  </button>
                </div>

                {/* Missing Details */}
                {g.missingFields?.length > 0 && (
                  <div className="bg-amber-50 border border-amber-200 p-4 rounded-lg space-y-2">
                    <p className="text-xs font-bold text-amber-900">
                      Policy Updated ({g.policyVersion}): Provide newly required details for the same case {g.referenceNumber}.
                    </p>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {g.missingFields.map((mf) => (
                        <input
                          key={mf.field_id}
                          type="text"
                          placeholder={`${mf.prompt} (${mf.field_id})`}
                          value={
                            missingAnswers[g._id]?.[mf.field_id] || ""
                          }
                          onChange={(e) =>
                            setMissingAnswers((prev) => ({
                              ...prev,
                              [g._id]: {
                                ...(prev[g._id] || {}),
                                [mf.field_id]: e.target.value,
                              },
                            }))
                          }
                          className="border border-amber-300 rounded px-3 py-1.5 text-sm bg-white"
                        />
                      ))}
                    </div>

                    <button
                      onClick={() => handleMissingSubmit(g._id)}
                      disabled={loading}
                      className="px-3 py-1.5 text-xs font-semibold bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-50"
                    >
                      Submit Missing Details
                    </button>
                  </div>
                )}

                {/* Extension 03: Linked Department Tasks Summary */}
                {g.tasks?.length > 0 && (
                  <div className="bg-slate-50 border border-slate-200 p-3 rounded-lg text-xs space-y-1.5">
                    <p className="font-bold text-slate-800">
                      Department Tasks ({g.tasks.filter((t) => t.status === "COMPLETED").length}/{g.tasks.length} Completed)
                    </p>
                    <div className="space-y-1">
                      {g.tasks.map((t) => (
                        <div key={t.taskId} className="flex flex-wrap items-center justify-between gap-2 text-slate-700">
                          <span>
                            <strong>{t.taskId}</strong>: {t.title} ({t.ownerName || t.departmentName})
                          </span>
                          <span className="font-semibold">
                            {t.status}
                            {t.dependsOn?.length > 0 && t.status === "BLOCKED"
                              ? ` (waiting on ${t.dependsOn.join(", ")})`
                              : ""}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Citizen Reminders */}
                {g.citizenEngagement?.reminders?.length > 0 && (
                  <div className="bg-blue-50 border border-blue-200 p-3 rounded-lg text-xs text-blue-900">
                    <strong>
                      Reminders Sent ({g.citizenEngagement.reminderCount}):
                    </strong>{" "}
                    {
                      g.citizenEngagement.reminders[
                        g.citizenEngagement.reminders.length - 1
                      ].message
                    }
                  </div>
                )}

                {/* Dispute Resolution */}
                {["RESOLVED", "CLOSED"].includes(g.status) && (
                  <div className="bg-slate-50 border border-slate-200 p-3 rounded-lg space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        placeholder="Reason for disputing resolution..."
                        value={disputeReasons[g._id] || ""}
                        onChange={(e) =>
                          setDisputeReasons((prev) => ({
                            ...prev,
                            [g._id]: e.target.value,
                          }))
                        }
                        className="flex-1 min-w-[200px] border border-slate-300 rounded px-3 py-1.5 text-xs bg-white"
                      />
                      <input
                        type="text"
                        placeholder="Optional supporting evidence / photo note..."
                        value={disputeEvidence[g._id] || ""}
                        onChange={(e) =>
                          setDisputeEvidence((prev) => ({
                            ...prev,
                            [g._id]: e.target.value,
                          }))
                        }
                        className="flex-1 min-w-[180px] border border-slate-300 rounded px-3 py-1.5 text-xs bg-white"
                      />
                      <button
                        onClick={() => handleDispute(g._id)}
                        disabled={loading}
                        className="px-3 py-1.5 text-xs font-semibold bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50"
                      >
                        Dispute Resolution & Reopen
                      </button>
                    </div>
                  </div>
                )}

                {/* Complete Audit Timeline under Same Grievance ID */}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedTimelines((prev) => ({
                        ...prev,
                        [g._id]: !prev[g._id],
                      }))
                    }
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    {expandedTimelines[g._id]
                      ? "Hide Full Timeline & SLA History"
                      : `View Full Timeline (${g.statusHistory?.length || 0} events)`}
                  </button>

                  {expandedTimelines[g._id] && (
                    <div className="mt-2 bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-2">
                      {g.deadlineHistory?.length > 0 && (
                        <div>
                          <p className="font-bold text-slate-700">Previous Deadlines:</p>
                          {g.deadlineHistory.map((d, idx) => (
                            <p key={idx} className="text-slate-600">
                              • L{d.level} ({d.ownerRole}): Due {new Date(d.deadline).toLocaleString()} — {d.reason}
                            </p>
                          ))}
                        </div>
                      )}
                      {g.officerHistory?.length > 0 && (
                        <div>
                          <p className="font-bold text-slate-700">Officer Assignment History:</p>
                          {g.officerHistory.map((o, idx) => (
                            <p key={idx} className="text-slate-600">
                              • L{o.level} ({o.ownerRole}): {o.officerName} ({o.reason})
                            </p>
                          ))}
                        </div>
                      )}
                      <div className="space-y-1">
                        <p className="font-bold text-slate-700">Chronological Events:</p>
                        {(g.statusHistory || []).map((ev, idx) => (
                          <div key={idx} className="border-l-2 border-blue-500 pl-2">
                            <p className="font-semibold text-slate-800">
                              {ev.previousStatus} → {ev.newStatus} ({ev.changedByName})
                            </p>
                            <p className="text-slate-600">{ev.note}</p>
                            <p className="text-[10px] text-slate-400">
                              {new Date(ev.timestamp).toLocaleString()}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Public Trace Modal */}
      {publicTrace && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[80vh] overflow-y-auto p-6 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-lg">
                Public-Safe Trace: {publicTrace.referenceNumber}
              </h3>

              <button
                onClick={() => setPublicTrace(null)}
                className="text-slate-500 hover:text-slate-800 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="text-xs bg-slate-100 p-3 rounded-lg space-y-1">
              <p>
                <strong>Citizen Identity:</strong>{" "}
                {publicTrace.citizenIdentity}
              </p>

              <p>
                <strong>Location:</strong> {publicTrace.location}
              </p>

              <p>
                <strong>Department:</strong>{" "}
                {publicTrace.assignedDepartmentName}
              </p>
            </div>

            {publicTrace.securityAuditLogs?.length > 0 && (
              <div className="bg-purple-50 border border-purple-200 p-3 rounded-lg text-xs space-y-1">
                <p className="font-bold text-purple-900">
                  Blocked Adversarial Actions:
                </p>

                {publicTrace.securityAuditLogs.map((l, idx) => (
                  <p key={idx} className="text-purple-800">
                    • [{l.actionAttempted}] {l.blockedReason}
                  </p>
                ))}
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase text-slate-500">
                Timeline
              </p>

              {publicTrace.timeline?.length > 0 ? (
                publicTrace.timeline.map((t, idx) => (
                  <div
                    key={idx}
                    className="text-xs border-l-2 border-blue-500 pl-3 py-1"
                  >
                    <p className="font-semibold">
                      {t.previousStatus} → {t.newStatus} (
                      {t.changedByName})
                    </p>

                    <p className="text-slate-600">{t.note}</p>
                  </div>
                ))
              ) : (
                <p className="text-sm text-slate-500">
                  No timeline available.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
