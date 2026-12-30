import { useState } from "react";
import { extensionsService } from "../../services/extensionsService";

// Tiny valid 1x1 / 2x2 base64 PNG samples for instant demo verification
const SAMPLE_BEFORE_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8BQzwAEjFAMAAZAAQ/7s9MAAAAASUVORK5CYII=";
const SAMPLE_AFTER_PLAUSIBLE_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR42mNk+M9Qz8BQz8DQwAAAD+YBA/2vZ6gAAAAASUVORK5CYII=";

export default function GrievanceExtensionsSection({ grievance, onRefresh }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [beforeFileUrl, setBeforeFileUrl] = useState("");
  const [afterFileUrl, setAfterFileUrl] = useState("");

  if (!grievance) return null;

  const createBurstPipeDemoTasks = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await extensionsService.addLinkedTasks(grievance._id, [
        {
          taskId: "T-PIPE",
          title: "Repair burst water pipe",
          departmentId: "D002",
          departmentName: "Water Supply Department",
          slaDays: 2,
          dependsOn: [],
        },
        {
          taskId: "T-LIGHT",
          title: "Inspect damaged streetlight",
          departmentId: "D005",
          departmentName: "Electricity Distribution Department",
          slaDays: 2,
          dependsOn: [],
        },
        {
          taskId: "T-ROAD",
          title: "Repair damaged road surface",
          departmentId: "D001",
          departmentName: "Public Works Department",
          slaDays: 4,
          dependsOn: ["T-PIPE"],
        },
      ]);
      setMsg("Created 3 linked tasks. Road repair is BLOCKED until pipe repair completes.");
      await onRefresh();
    } catch (err) {
      setMsg(err.response?.data?.message || err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleTaskStatus = async (taskId, status) => {
    setBusy(true);
    setMsg(null);
    try {
      await extensionsService.updateTaskStatus(grievance._id, taskId, status);
      setMsg(`Task ${taskId} updated to ${status}.`);
      await onRefresh();
    } catch (err) {
      setMsg(err.response?.data?.message || err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleTransfer = async (task, toDepartmentId, toDepartmentName) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await extensionsService.transferTask(grievance._id, task.taskId, {
        toDepartmentId,
        toDepartmentName,
        progressMade: false,
        note: "Returned without field progress",
      });
      setMsg(res.message);
      await onRefresh();
    } catch (err) {
      setMsg(err.response?.data?.message || err.message);
    } finally {
      setBusy(false);
    }
  };

  const runVerificationPreset = async (mode) => {
    setBusy(true);
    setMsg(null);
    try {
      const now = Date.now();
      const payload =
        mode === "plausible"
          ? {
              notes: "Plausible repair with matching GPS and valid chronological timestamps",
              beforePhoto: {
                label: "Before repair",
                dataUrl: beforeFileUrl || SAMPLE_BEFORE_PNG,
                lat: 19.1383,
                lng: 77.321,
                capturedAt: new Date(now - 3600 * 1000).toISOString(),
              },
              afterPhoto: {
                label: "After repair",
                dataUrl: afterFileUrl || SAMPLE_AFTER_PLAUSIBLE_PNG,
                lat: 19.1384,
                lng: 77.3211,
                capturedAt: new Date(now).toISOString(),
              },
            }
          : {
              notes: "Reused before photo & mismatched GPS location",
              beforePhoto: {
                label: "Before repair",
                dataUrl: beforeFileUrl || SAMPLE_BEFORE_PNG,
                lat: 19.1383,
                lng: 77.321,
                capturedAt: new Date(now - 3600 * 1000).toISOString(),
              },
              afterPhoto: {
                label: "Reused / mismatched after photo",
                dataUrl: beforeFileUrl || SAMPLE_BEFORE_PNG, // Reused!
                lat: 19.25,
                lng: 77.45, // > 15km away!
                capturedAt: null, // Missing timestamp
              },
            };

      const res = await extensionsService.verifyFieldRepair(grievance._id, payload);
      setMsg(`Field Verification ${res.verification.verificationId}: ${res.verification.comparison.verdict}`);
      await onRefresh();
    } catch (err) {
      setMsg(err.response?.data?.message || err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = (file, setter) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setter(String(reader.result || ""));
    reader.readAsDataURL(file);
  };

  const handleHumanReview = async (verificationId, decision) => {
    setBusy(true);
    try {
      await extensionsService.reviewFieldVerification(grievance._id, verificationId, {
        decision,
        note: `Human reviewer marked as ${decision}`,
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 mt-6">
      {msg && (
        <div className="bg-blue-50 border border-blue-200 text-blue-900 p-3 rounded-xl text-sm font-medium">
          {msg}
        </div>
      )}

      {/* Policy, SLA & Escalation Summary (Ext 01, 02, 07) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <h3 className="font-bold text-slate-900">
          Policy, SLA & Security Metadata
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <div className="bg-slate-50 p-3 rounded-lg">
            <p className="text-slate-500">Policy Version</p>
            <p className="font-bold text-slate-900">{grievance.policyVersion || "V1"}</p>
          </div>
          <div className="bg-slate-50 p-3 rounded-lg">
            <p className="text-slate-500">Effective Dept / SLA</p>
            <p className="font-bold text-slate-900">
              {grievance.assignedDepartmentName || "Default"} ({grievance.slaDays || 5}d)
            </p>
          </div>
          <div className="bg-slate-50 p-3 rounded-lg">
            <p className="text-slate-500">Escalation Level</p>
            <p className="font-bold text-slate-900">
              L{grievance.escalation?.level || 0} ({grievance.escalation?.ownerRole || "DUTY_OFFICER"})
            </p>
          </div>
          <div className="bg-slate-50 p-3 rounded-lg">
            <p className="text-slate-500">Human Intervention</p>
            <p className={`font-bold ${grievance.escalation?.needsHumanIntervention ? "text-red-600" : "text-slate-900"}`}>
              {grievance.escalation?.needsHumanIntervention ? "REQUIRED" : "No"}
            </p>
          </div>
        </div>

        {grievance.securityAuditLogs?.length > 0 && (
          <div className="bg-purple-50 border border-purple-200 rounded-lg p-3 text-xs space-y-1">
            <p className="font-bold text-purple-900">
              Blocked Adversarial Actions ({grievance.securityAuditLogs.length})
            </p>
            {grievance.securityAuditLogs.map((l, i) => (
              <p key={i} className="text-purple-800">
                • [{l.actionAttempted}] {l.blockedReason}
              </p>
            ))}
          </div>
        )}
      </div>

      {/* Extension 03: Linked Tasks & Hand-off Loops */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-slate-900">
              Linked Department Tasks & Hand-off Loop Guard (Ext 03)
            </h3>
            <p className="text-xs text-slate-500">
              Grievance stays open until all linked tasks complete. Unchanged A → B → A transfers stop automatically.
            </p>
          </div>
          <button
            onClick={createBurstPipeDemoTasks}
            disabled={busy}
            className="px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            + Add Burst Pipe Demo Tasks
          </button>
        </div>

        {(grievance.tasks || []).length === 0 ? (
          <p className="text-xs text-slate-500">No linked tasks created yet.</p>
        ) : (
          <div className="space-y-3">
            {grievance.tasks.map((t) => (
              <div
                key={t.taskId}
                className="border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="text-xs space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold">{t.taskId}</span>
                    <span className="font-semibold text-sm text-slate-900">{t.title}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full font-bold ${
                        t.status === "COMPLETED"
                          ? "bg-emerald-100 text-emerald-800"
                          : t.status === "BLOCKED"
                            ? "bg-amber-100 text-amber-800"
                            : t.status === "ESCALATED"
                              ? "bg-red-100 text-red-800"
                              : "bg-blue-100 text-blue-800"
                      }`}
                    >
                      {t.status}
                    </span>
                  </div>
                  <p className="text-slate-600">
                    Owner: <strong>{t.ownerName || t.departmentName}</strong>
                    {t.dependsOn?.length > 0 && ` · Waiting on: ${t.dependsOn.join(", ")}`}
                  </p>
                  {t.loopDetected && (
                    <p className="text-red-700 font-semibold">
                      Loop Stopped! Assigned to: {t.escalatedTo}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {t.status !== "COMPLETED" && (
                    <button
                      onClick={() => handleTaskStatus(t.taskId, "COMPLETED")}
                      disabled={busy}
                      className="px-3 py-1 text-xs font-semibold bg-emerald-600 text-white rounded-lg"
                    >
                      Complete Task
                    </button>
                  )}
                  {!t.loopDetected && t.status !== "COMPLETED" && (
                    <>
                      <button
                        onClick={() =>
                          handleTransfer(
                            t,
                            t.departmentId === "D002" ? "D001" : "D002",
                            t.departmentId === "D002"
                              ? "Public Works Department"
                              : "Water Supply Department"
                          )
                        }
                        disabled={busy}
                        className="px-3 py-1 text-xs font-semibold bg-amber-600 text-white rounded-lg"
                      >
                        Transfer Unchanged (Test Loop)
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Extension 04: Field Verification & Anti-Spoofing */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-slate-900">
              Field Verification & Anti-Spoofing (Ext 04)
            </h3>
            <p className="text-xs text-slate-500">
              Upload photos or run sample checks. AI assessment alone cannot prove a repair; doubtful evidence goes to human review.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => runVerificationPreset("plausible")}
              disabled={busy}
              className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg"
            >
              Verify Plausible Repair
            </button>
            <button
              onClick={() => runVerificationPreset("spoofed")}
              disabled={busy}
              className="px-3 py-1.5 text-xs font-semibold bg-red-600 text-white rounded-lg"
            >
              Test Reused / Mismatched Photo
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Optional Before Photo</label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => handleFileUpload(e.target.files?.[0], setBeforeFileUrl)}
              className="block w-full text-xs"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Optional After Photo</label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => handleFileUpload(e.target.files?.[0], setAfterFileUrl)}
              className="block w-full text-xs"
            />
          </div>
        </div>

        {(grievance.fieldVerifications || []).map((v) => (
          <div key={v.verificationId} className="border border-slate-200 rounded-lg p-4 text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">
                {v.verificationId} — Verdict:{" "}
                <span
                  className={
                    v.comparison?.verdict === "PLAUSIBLE"
                      ? "text-emerald-700"
                      : "text-red-700"
                  }
                >
                  {v.comparison?.verdict}
                </span>
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-100 font-semibold">
                Human Review: {v.humanReview?.status}
              </span>
            </div>
            <p className="text-slate-700">{v.comparison?.explanation}</p>
            {(v.beforePhoto?.dataUrl || v.afterPhoto?.dataUrl) && (
              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-2.5 rounded-lg">
                <div>
                  <p className="text-[11px] font-semibold text-slate-600 mb-1">
                    Before: {v.beforePhoto?.label}
                  </p>
                  {v.beforePhoto?.dataUrl?.startsWith("data:image/") && (
                    <img
                      src={v.beforePhoto.dataUrl}
                      alt="Before repair"
                      className="h-24 w-full object-contain rounded border border-slate-200 bg-white"
                    />
                  )}
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-slate-600 mb-1">
                    After: {v.afterPhoto?.label}
                  </p>
                  {v.afterPhoto?.dataUrl?.startsWith("data:image/") && (
                    <img
                      src={v.afterPhoto.dataUrl}
                      alt="After repair"
                      className="h-24 w-full object-contain rounded border border-slate-200 bg-white"
                    />
                  )}
                </div>
              </div>
            )}
            {v.comparison?.matched?.length > 0 && (
              <p className="text-emerald-700">
                <strong>Matched:</strong> {v.comparison.matched.join(" | ")}
              </p>
            )}
            {v.comparison?.suspicious?.length > 0 && (
              <p className="text-red-700">
                <strong>Suspicious:</strong> {v.comparison.suspicious.join(" | ")}
              </p>
            )}
            {v.comparison?.uncertain?.length > 0 && (
              <p className="text-amber-700">
                <strong>Uncertain:</strong> {v.comparison.uncertain.join(" | ")}
              </p>
            )}
            {v.humanReview?.status !== "APPROVED" && (
              <div className="flex gap-2 pt-1">
                <button
                  onClick={() => handleHumanReview(v.verificationId, "APPROVED")}
                  className="px-3 py-1 bg-emerald-600 text-white rounded font-semibold"
                >
                  Human Approve
                </button>
                <button
                  onClick={() => handleHumanReview(v.verificationId, "MORE_EVIDENCE_REQUESTED")}
                  className="px-3 py-1 bg-amber-600 text-white rounded font-semibold"
                >
                  Request More Evidence
                </button>
                <button
                  onClick={() => handleHumanReview(v.verificationId, "REJECTED")}
                  className="px-3 py-1 bg-red-600 text-white rounded font-semibold"
                >
                  Reject Evidence
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
