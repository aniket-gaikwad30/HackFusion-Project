import { useState } from "react";
import { extensionsService } from "../../services/extensionsService";

// Render a clear visible sample PNG via canvas for demo presets
function makeSamplePhotoDataUrl(title, bgColor, accentColor, isRepaired = false) {
  if (typeof document === "undefined") {
    return "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8BQzwAEjFAMAAZAAQ/7s9MAAAAASUVORK5CYII=";
  }
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 180;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 320, 180);

  // Road surface
  ctx.fillStyle = "#334155";
  ctx.fillRect(0, 70, 320, 110);

  if (!isRepaired) {
    // Pothole / damage
    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.ellipse(160, 125, 58, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 3;
    ctx.stroke();
  } else {
    // Fresh asphalt patch
    ctx.fillStyle = accentColor;
    ctx.fillRect(95, 98, 130, 52);
    ctx.strokeStyle = "#22c55e";
    ctx.lineWidth = 3;
    ctx.strokeRect(95, 98, 130, 52);
  }

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 14px sans-serif";
  ctx.fillText(title, 14, 28);
  ctx.font = "11px monospace";
  ctx.fillText("Nanded Civic Field Photo", 14, 48);
  return canvas.toDataURL("image/png");
}

export default function GrievanceExtensionsSection({ grievance, onRefresh }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [beforeFileUrl, setBeforeFileUrl] = useState("");
  const [afterFileUrl, setAfterFileUrl] = useState("");
  const [showAddTask, setShowAddTask] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskDeptId, setNewTaskDeptId] = useState("D001");
  const [newTaskSlaDays, setNewTaskSlaDays] = useState(3);
  const [newTaskDependsOn, setNewTaskDependsOn] = useState("");

  if (!grievance) return null;

  const DEPT_OPTIONS = [
    { id: "D001", name: "Public Works Department" },
    { id: "D002", name: "Water Supply Department" },
    { id: "D003", name: "Sanitation Department" },
    { id: "D005", name: "Electricity Distribution Department" },
    { id: "D021", name: "Road Inspection Cell" },
    { id: "D022", name: "Water Operations Cell" },
  ];

  const createCustomTask = async (e) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    const dept = DEPT_OPTIONS.find((d) => d.id === newTaskDeptId) || DEPT_OPTIONS[0];
    setBusy(true);
    setMsg(null);
    try {
      await extensionsService.addLinkedTasks(grievance._id, [
        {
          title: newTaskTitle.trim(),
          departmentId: dept.id,
          departmentName: dept.name,
          slaDays: Number(newTaskSlaDays) || 3,
          dependsOn: newTaskDependsOn ? [newTaskDependsOn] : [],
        },
      ]);
      setNewTaskTitle("");
      setNewTaskDependsOn("");
      setShowAddTask(false);
      setMsg("Linked task created.");
      await onRefresh();
    } catch (err) {
      setMsg(err.response?.data?.message || err.message);
    } finally {
      setBusy(false);
    }
  };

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
      const defaultBefore = makeSamplePhotoDataUrl(
        "BEFORE: Road Pothole",
        "#1e293b",
        "#78350f",
        false
      );
      const defaultAfter = makeSamplePhotoDataUrl(
        "AFTER: Repaired Surface",
        "#0f172a",
        "#475569",
        true
      );
      const beforeUrl = beforeFileUrl || defaultBefore;
      const afterUrl = afterFileUrl || defaultAfter;

      const payload =
        mode === "uploaded"
          ? {
              notes: "Officer-uploaded before and after field photos",
              beforePhoto: {
                label: "Before repair (Uploaded)",
                dataUrl: beforeUrl,
                lat: 19.1383,
                lng: 77.321,
                capturedAt: new Date(now - 3600 * 1000).toISOString(),
              },
              afterPhoto: {
                label: "After repair (Uploaded)",
                dataUrl: afterUrl,
                lat: 19.1384,
                lng: 77.3211,
                capturedAt: new Date(now).toISOString(),
              },
            }
          : mode === "plausible"
            ? {
                notes: "Plausible repair with matching GPS and valid chronological timestamps",
                beforePhoto: {
                  label: "Before repair",
                  dataUrl: beforeUrl,
                  lat: 19.1383,
                  lng: 77.321,
                  capturedAt: new Date(now - 3600 * 1000).toISOString(),
                },
                afterPhoto: {
                  label: "After repair",
                  dataUrl: afterUrl,
                  lat: 19.1384,
                  lng: 77.3211,
                  capturedAt: new Date(now).toISOString(),
                },
              }
            : {
                notes: "Reused before photo & mismatched GPS location",
                beforePhoto: {
                  label: "Before repair",
                  dataUrl: beforeUrl,
                  lat: 19.1383,
                  lng: 77.321,
                  capturedAt: new Date(now - 3600 * 1000).toISOString(),
                },
                afterPhoto: {
                  label: "Reused / mismatched after photo",
                  dataUrl: beforeUrl, // Reused!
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

        {(grievance.officerHistory?.length > 0 ||
          grievance.deadlineHistory?.length > 0 ||
          grievance.disputeHistory?.length > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs pt-2">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
              <p className="font-bold text-slate-700">
                Officer History ({grievance.officerHistory?.length || 0})
              </p>
              {(grievance.officerHistory || []).map((o, idx) => (
                <p key={idx} className="text-slate-600">
                  • L{o.level} ({o.ownerRole}): {o.officerName}
                </p>
              ))}
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
              <p className="font-bold text-slate-700">
                Previous Deadlines ({grievance.deadlineHistory?.length || 0})
              </p>
              {(grievance.deadlineHistory || []).map((d, idx) => (
                <p key={idx} className="text-slate-600">
                  • L{d.level}: {new Date(d.deadline).toLocaleDateString()} — {d.reason}
                </p>
              ))}
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
              <p className="font-bold text-slate-700">
                Citizen Disputes ({grievance.disputeHistory?.length || 0})
              </p>
              {(grievance.disputeHistory || []).map((dp, idx) => (
                <p key={idx} className="text-slate-600">
                  • {dp.reason} ({new Date(dp.disputedAt).toLocaleDateString()})
                </p>
              ))}
            </div>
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
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setShowAddTask((v) => !v)}
              disabled={busy}
              className="px-3 py-1.5 text-xs font-semibold border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50"
            >
              {showAddTask ? "Cancel" : "+ Custom Linked Task"}
            </button>
            <button
              onClick={createBurstPipeDemoTasks}
              disabled={busy}
              className="px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              + Add Burst Pipe Demo Tasks
            </button>
          </div>
        </div>

        {showAddTask && (
          <form onSubmit={createCustomTask} className="bg-slate-50 border border-slate-200 rounded-lg p-3 grid grid-cols-1 md:grid-cols-4 gap-2 text-xs">
            <input
              type="text"
              placeholder="Task title (e.g. Inspect pole)"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              required
              className="border border-slate-300 rounded px-2.5 py-1.5 bg-white"
            />
            <select
              value={newTaskDeptId}
              onChange={(e) => setNewTaskDeptId(e.target.value)}
              className="border border-slate-300 rounded px-2.5 py-1.5 bg-white"
            >
              {DEPT_OPTIONS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.id} — {d.name}
                </option>
              ))}
            </select>
            <select
              value={newTaskDependsOn}
              onChange={(e) => setNewTaskDependsOn(e.target.value)}
              className="border border-slate-300 rounded px-2.5 py-1.5 bg-white"
            >
              <option value="">No prerequisite (Can start now)</option>
              {(grievance.tasks || []).map((t) => (
                <option key={t.taskId} value={t.taskId}>
                  Must wait on: {t.taskId} ({t.title})
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                max={30}
                value={newTaskSlaDays}
                onChange={(e) => setNewTaskSlaDays(e.target.value)}
                className="w-16 border border-slate-300 rounded px-2 py-1.5 bg-white"
                title="Deadline days"
              />
              <button
                type="submit"
                disabled={busy}
                className="flex-1 bg-slate-900 text-white font-semibold rounded px-3 py-1.5"
              >
                Add Task
              </button>
            </div>
          </form>
        )}

        {(grievance.tasks || []).length === 0 ? (
          <p className="text-xs text-slate-500">No linked tasks created yet.</p>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div className="bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 text-blue-900">
                <strong>Can Start Now (Parallel):</strong>{" "}
                {grievance.tasks.filter((t) => ["READY", "IN_PROGRESS"].includes(t.status)).length}
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-amber-900">
                <strong>Must Wait (Blocked):</strong>{" "}
                {grievance.tasks.filter((t) => t.status === "BLOCKED").length}
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-emerald-900">
                <strong>Completed:</strong>{" "}
                {grievance.tasks.filter((t) => t.status === "COMPLETED").length} / {grievance.tasks.length}
              </div>
            </div>

            {grievance.tasks.map((t) => (
              <div
                key={t.taskId}
                className={`border rounded-lg p-4 space-y-2 ${
                  t.loopDetected
                    ? "border-red-300 bg-red-50/40"
                    : t.status === "BLOCKED"
                      ? "border-amber-300 bg-amber-50/30"
                      : "border-slate-200"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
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
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                        {t.status === "BLOCKED"
                          ? "Must Wait"
                          : ["READY", "IN_PROGRESS"].includes(t.status)
                            ? "Can Start Now"
                            : t.status}
                      </span>
                    </div>
                    <p className="text-slate-600">
                      Owner: <strong>{t.ownerName || t.departmentName}</strong>
                      {t.deadline && ` · Deadline: ${new Date(t.deadline).toLocaleDateString()}`}
                      {t.dependsOn?.length > 0 && ` · Waiting on: ${t.dependsOn.join(", ")}`}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {t.status === "READY" && (
                      <button
                        onClick={() => handleTaskStatus(t.taskId, "IN_PROGRESS")}
                        disabled={busy}
                        className="px-3 py-1 text-xs font-semibold bg-blue-600 text-white rounded-lg"
                      >
                        Start Work
                      </button>
                    )}
                    {t.status !== "COMPLETED" && (
                      <button
                        onClick={() => handleTaskStatus(t.taskId, "COMPLETED")}
                        disabled={busy || t.status === "BLOCKED"}
                        title={
                          t.status === "BLOCKED"
                            ? `Blocked waiting for ${t.dependsOn?.join(", ")}`
                            : "Mark task completed"
                        }
                        className="px-3 py-1 text-xs font-semibold bg-emerald-600 text-white rounded-lg disabled:opacity-40"
                      >
                        Complete Task
                      </button>
                    )}
                    {!t.loopDetected && t.status !== "COMPLETED" && (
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
                    )}
                  </div>
                </div>

                {t.loopDetected && (
                  <div className="bg-red-100 border border-red-200 rounded p-2.5 text-xs text-red-900">
                    <strong>Hand-off Loop Stopped!</strong> Transfers halted; Senior Officer alerted and assigned responsibility:{" "}
                    <strong>{t.escalatedTo}</strong>
                  </div>
                )}

                {t.transferHistory?.length > 0 && (
                  <div className="bg-slate-50 border border-slate-200 rounded p-2.5 text-[11px] space-y-1">
                    <p className="font-bold text-slate-700">
                      Transfer History ({t.transferHistory.length})
                    </p>
                    {t.transferHistory.map((tr, idx) => (
                      <p key={idx} className="text-slate-600">
                        {idx + 1}. {tr.fromDepartmentName} → {tr.toDepartmentName} ·{" "}
                        {tr.progressMade ? "Progress made" : "No progress"} ({new Date(tr.timestamp).toLocaleString()})
                      </p>
                    ))}
                  </div>
                )}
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
            {(beforeFileUrl || afterFileUrl) && (
              <button
                onClick={() => runVerificationPreset("uploaded")}
                disabled={busy}
                className="px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg"
              >
                Verify Uploaded Photos
              </button>
            )}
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
          <div className="space-y-2">
            <label className="block font-semibold">Upload Before Photo</label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => handleFileUpload(e.target.files?.[0], setBeforeFileUrl)}
              className="block w-full text-xs"
            />
            {beforeFileUrl && (
              <img
                src={beforeFileUrl}
                alt="Before preview"
                className="h-32 w-full object-contain rounded border border-slate-200 bg-slate-50"
              />
            )}
          </div>
          <div className="space-y-2">
            <label className="block font-semibold">Upload After Photo</label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => handleFileUpload(e.target.files?.[0], setAfterFileUrl)}
              className="block w-full text-xs"
            />
            {afterFileUrl && (
              <img
                src={afterFileUrl}
                alt="After preview"
                className="h-32 w-full object-contain rounded border border-slate-200 bg-slate-50"
              />
            )}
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3 rounded-lg">
                <div>
                  <p className="text-[11px] font-semibold text-slate-600 mb-1">
                    Before: {v.beforePhoto?.label}
                    {v.beforePhoto?.width && ` (${v.beforePhoto.width}×${v.beforePhoto.height})`}
                  </p>
                  {v.beforePhoto?.dataUrl?.startsWith("data:image/") && (
                    <img
                      src={v.beforePhoto.dataUrl}
                      alt="Before repair"
                      className="h-44 w-full object-contain rounded border border-slate-200 bg-white"
                    />
                  )}
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-slate-600 mb-1">
                    After: {v.afterPhoto?.label}
                    {v.afterPhoto?.width && ` (${v.afterPhoto.width}×${v.afterPhoto.height})`}
                  </p>
                  {v.afterPhoto?.dataUrl?.startsWith("data:image/") && (
                    <img
                      src={v.afterPhoto.dataUrl}
                      alt="After repair"
                      className="h-44 w-full object-contain rounded border border-slate-200 bg-white"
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
