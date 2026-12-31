import { useState, useEffect } from "react";
import { extensionsService } from "../../services/extensionsService";

const LEVEL_LABELS = {
  1: "Level 1: Duty Officer",
  2: "Level 2: Supervisor",
  3: "Level 3: Senior Officer",
};

export default function EscalatedControls({ grievances = [], onRefresh }) {
  const [demoOpen, setDemoOpen] = useState(false);
  const [demoCase, setDemoCase] = useState(null);
  const [simNow, setSimNow] = useState(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);

  // Human Intervention Modal
  const [reviewCase, setReviewCase] = useState(null);
  const [decision, setDecision] = useState("KEEP_OPEN");
  const [decisionNote, setDecisionNote] = useState("");
  const [nextHours, setNextHours] = useState(24);

  useEffect(() => {
    let cancelled = false;
    extensionsService
      .getEscalationDemo()
      .then((res) => {
        if (cancelled) return;
        setDemoCase(res.demoCase || null);
        setSimNow(res.simulatedNow || null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const humanInterventionCases = grievances.filter(
    (g) => g.escalation?.needsHumanIntervention
  );

  const runRealSlaCheck = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await extensionsService.evaluateSla();
      setFeedback({
        type: "success",
        text: `SLA evaluation complete: ${res.escalatedCases?.length || 0} case(s) escalated.`,
      });
      onRefresh?.();
    } catch (err) {
      setFeedback({ type: "error", text: err.response?.data?.message || err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleDemoAction = async (action) => {
    setBusy(true);
    setFeedback(null);
    try {
      let res;
      if (action === "start") {
        res = await extensionsService.startEscalationDemo();
      } else if (action === "dispute") {
        res = await extensionsService.disputeEscalationDemo(
          "Patch washed away after rain; pothole still hazardous."
        );
      } else if (action === "advance") {
        res = await extensionsService.advanceEscalationDemo({ hours: 26, days: 0 });
      } else if (action === "reset") {
        res = await extensionsService.resetEscalationDemo();
      }
      setDemoCase(res?.demoCase || null);
      setSimNow(res?.simulatedNow || null);
    } catch (err) {
      setFeedback({ type: "error", text: err.response?.data?.message || err.message });
    } finally {
      setBusy(false);
    }
  };

  const submitHumanDecision = async (e) => {
    e.preventDefault();
    if (!reviewCase || !decisionNote.trim()) return;
    setBusy(true);
    try {
      await extensionsService.recordHumanDecision(reviewCase._id, {
        decision,
        note: decisionNote.trim(),
        nextDeadlineHours: Number(nextHours) || 24,
      });
      setReviewCase(null);
      setDecisionNote("");
      setFeedback({
        type: "success",
        text: `Manual administrator decision recorded for ${reviewCase.referenceNumber}.`,
      });
      onRefresh?.();
    } catch (err) {
      setFeedback({ type: "error", text: err.response?.data?.message || err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Escalation Alerts & Human Intervention Banner */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="px-2.5 py-1 rounded-full font-bold bg-slate-100 text-slate-800">
            Hierarchy: L1 Duty Officer → L2 Supervisor → L3 Senior Officer → Human Intervention
          </span>
          {humanInterventionCases.length > 0 && (
            <span className="px-2.5 py-1 rounded-full font-bold bg-rose-100 text-rose-800">
              {humanInterventionCases.length} Case(s) Require Human Intervention
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={runRealSlaCheck}
            disabled={busy}
            className="px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
          >
            Check SLA Deadlines Now
          </button>
          <button
            type="button"
            onClick={() => setDemoOpen((v) => !v)}
            className="px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            {demoOpen ? "Hide Simulated Clock Demo" : "DEMO CHECK: Simulated Clock"}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl text-xs font-medium ${
            feedback.type === "error"
              ? "bg-rose-50 text-rose-800 border border-rose-200"
              : "bg-emerald-50 text-emerald-800 border border-emerald-200"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Prominent Human Intervention Queue */}
      {humanInterventionCases.length > 0 && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-rose-900">
            Mandatory Human Intervention Required (Senior Officer Deadline Missed)
          </p>
          <div className="space-y-2">
            {humanInterventionCases.map((g) => (
              <div
                key={g._id}
                className="bg-white border border-rose-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div>
                  <p className="font-bold text-slate-900">
                    {g.referenceNumber} · {g.category} · {g.location}
                  </p>
                  <p className="text-slate-600">
                    Missed Deadlines: {g.deadlineHistory?.length || 0} · Disputes:{" "}
                    {g.disputeHistory?.length || 0} · Original Submitted:{" "}
                    {new Date(g.originalSubmittedAt || g.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReviewCase(g)}
                  className="px-3 py-1.5 font-semibold bg-rose-600 text-white rounded-lg hover:bg-rose-700"
                >
                  Record Manual Decision
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Isolated DEMO CHECK: Simulated Clock */}
      {demoOpen && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-amber-950 text-sm">
                DEMO CHECK — Simulated Clock (Isolated Demo Data, Separate from Real Cases)
              </h3>
              <p className="text-xs text-amber-900">
                Simulated Clock:{" "}
                <strong className="font-mono">
                  {simNow ? new Date(simNow).toLocaleString() : "Live"}
                </strong>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleDemoAction("start")}
                disabled={busy}
                className="px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg"
              >
                1. Start Demo (Duty Officer Resolved)
              </button>
              <button
                type="button"
                onClick={() => handleDemoAction("dispute")}
                disabled={busy || !demoCase || !["RESOLVED", "CLOSED"].includes(demoCase.status)}
                className="px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg disabled:opacity-40"
              >
                2. Citizen Disputes → Supervisor (L2)
              </button>
              <button
                type="button"
                onClick={() => handleDemoAction("advance")}
                disabled={busy || !demoCase || demoCase.escalation?.needsHumanIntervention}
                className="px-3 py-1.5 text-xs font-semibold bg-rose-600 text-white rounded-lg disabled:opacity-40"
              >
                3. Advance Clock +26h (Miss Deadline)
              </button>
              <button
                type="button"
                onClick={() => handleDemoAction("reset")}
                disabled={busy}
                className="px-3 py-1.5 text-xs font-semibold bg-white border border-amber-300 text-amber-900 rounded-lg"
              >
                Reset Demo
              </button>
            </div>
          </div>

          {demoCase && (
            <div className="bg-white border border-amber-200 rounded-xl p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-slate-900">
                    {demoCase.referenceNumber}
                  </span>
                  <span className="px-2 py-0.5 rounded-full font-bold bg-blue-100 text-blue-800">
                    {LEVEL_LABELS[demoCase.escalation?.level || 1]}
                  </span>
                  <span className="px-2 py-0.5 rounded-full font-bold bg-slate-100 text-slate-800">
                    Status: {demoCase.status}
                  </span>
                  {demoCase.escalation?.needsHumanIntervention && (
                    <span className="px-2 py-0.5 rounded-full font-bold bg-rose-600 text-white">
                      HUMAN INTERVENTION REQUIRED
                    </span>
                  )}
                </div>
                <span className="text-slate-500">
                  Due: {demoCase.dueAt ? new Date(demoCase.dueAt).toLocaleString() : "—"}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="bg-slate-50 rounded-lg p-3 space-y-1">
                  <p className="font-bold text-slate-700">
                    Chronological Timeline ({demoCase.statusHistory?.length || 0} events)
                  </p>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {(demoCase.statusHistory || []).map((h, i) => (
                      <div key={i} className="border-l-2 border-blue-500 pl-2">
                        <p className="font-semibold text-slate-900">
                          {h.previousStatus} → {h.newStatus} ({h.changedByName})
                        </p>
                        <p className="text-slate-600">{h.note}</p>
                        <p className="text-[10px] text-slate-400">
                          {new Date(h.timestamp).toLocaleString()}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-slate-50 rounded-lg p-3 space-y-2">
                  <div>
                    <p className="font-bold text-slate-700">
                      Previous Deadlines ({demoCase.deadlineHistory?.length || 0})
                    </p>
                    {(demoCase.deadlineHistory || []).map((d, i) => (
                      <p key={i} className="text-slate-600">
                        • L{d.level} ({d.ownerRole}): {d.reason}
                      </p>
                    ))}
                  </div>
                  <div>
                    <p className="font-bold text-slate-700">
                      Officer Assignment History ({demoCase.officerHistory?.length || 0})
                    </p>
                    {(demoCase.officerHistory || []).map((o, i) => (
                      <p key={i} className="text-slate-600">
                        • L{o.level} ({o.ownerRole}): {o.officerName}
                      </p>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Human Intervention Manual Decision Modal */}
      {reviewCase && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={submitHumanDecision}
            className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 text-sm"
          >
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-slate-900">
                Human Intervention Decision — {reviewCase.referenceNumber}
              </h3>
              <button
                type="button"
                onClick={() => setReviewCase(null)}
                className="text-slate-500 font-bold"
              >
                ✕
              </button>
            </div>
            <div className="text-xs bg-slate-50 p-3 rounded-lg space-y-1">
              <p><strong>Original Submitted:</strong> {new Date(reviewCase.originalSubmittedAt || reviewCase.createdAt).toLocaleString()}</p>
              <p><strong>Missed Deadlines:</strong> {reviewCase.deadlineHistory?.length || 0}</p>
              <p><strong>Disputes:</strong> {reviewCase.disputeHistory?.length || 0}</p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Decision</label>
              <select
                value={decision}
                onChange={(e) => setDecision(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs"
              >
                <option value="KEEP_OPEN">Keep Open &amp; Set New Supervised Deadline</option>
                <option value="RESOLVE">Mark Manually Resolved</option>
              </select>
            </div>
            {decision === "KEEP_OPEN" && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Next Deadline (Hours)
                </label>
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={nextHours}
                  onChange={(e) => setNextHours(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Administrator Decision Note *
              </label>
              <textarea
                rows={3}
                required
                value={decisionNote}
                onChange={(e) => setDecisionNote(e.target.value)}
                placeholder="Record manual review decision and corrective action..."
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReviewCase(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold bg-rose-600 text-white rounded-lg hover:bg-rose-700"
              >
                Save Decision
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
