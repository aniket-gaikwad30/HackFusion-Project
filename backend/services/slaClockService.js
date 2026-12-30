import Grievance from "../models/Grievance.js";
import Notification from "../models/Notification.js";
import { getActivePolicyState, resolveEffectiveRule } from "./policyEngine.js";

/**
 * Extensions 05 & 07:
 * - Simulated clock for deterministic SLA & escalation testing
 * - Idempotent SLA escalation: Duty Officer (0) -> Supervisor (1) -> Senior Officer (2) -> Human Intervention
 * - Citizen dispute reopening under the same grievance ID
 * - Silent citizen reminders & urgent human attention flagging (silence never auto-closes)
 */

const ROLE_BY_LEVEL = ["DUTY_OFFICER", "SUPERVISOR", "SENIOR_OFFICER"];
const ROLE_LABEL_BY_LEVEL = ["Duty Officer", "Supervisor", "Senior Officer"];

export async function getSimulatedNow() {
  const state = await getActivePolicyState();
  const offset = state.simulatedClockOffsetMs || 0;
  return new Date(Date.now() + offset);
}

export async function advanceSimulatedClock({ hours = 0, days = 0 }) {
  const state = await getActivePolicyState();
  const addMs = (Number(hours) * 60 * 60 + Number(days) * 24 * 60 * 60) * 1000;
  state.simulatedClockOffsetMs = (state.simulatedClockOffsetMs || 0) + addMs;
  await state.save();
  return new Date(Date.now() + state.simulatedClockOffsetMs);
}

export async function resetSimulatedClock() {
  const state = await getActivePolicyState();
  state.simulatedClockOffsetMs = 0;
  await state.save();
  return new Date();
}

/**
 * Evaluate all open grievances against the current (or simulated) clock.
 * Processes each missed-deadline trigger at most once.
 */
export async function evaluateSlaAndSilentCitizens() {
  const policyState = await getActivePolicyState();
  const now = new Date(Date.now() + (policyState.simulatedClockOffsetMs || 0));

  const openGrievances = await Grievance.find({
    status: { $nin: ["RESOLVED", "CLOSED", "REJECTED"] },
  });

  const escalatedCases = [];
  const silentReminders = [];

  for (const g of openGrievances) {
    // 1. Check Silent Citizens (Extension 05): missing fields or pending confirmation
    const hasMissing = (g.missingFields || []).length > 0;
    const isDraftPending = g.status === "DRAFT";
    if (hasMissing || isDraftPending) {
      const refTime = g.citizenEngagement?.lastPromptedAt || g.updatedAt || g.createdAt;
      const hoursSilent = (now.getTime() - new Date(refTime).getTime()) / (1000 * 60 * 60);

      if (hoursSilent >= 24) {
        const triggerKey = `SILENT_REMINDER_${Math.floor(hoursSilent / 24)}`;
        if (!(g.escalation.processedTriggers || []).includes(triggerKey)) {
          g.citizenEngagement.reminderCount = (g.citizenEngagement.reminderCount || 0) + 1;
          g.citizenEngagement.lastPromptedAt = now;
          g.citizenEngagement.reminders.push({
            sentAt: now,
            channel: g.customFields?.channel || "portal",
            message: `Reminder #${g.citizenEngagement.reminderCount}: Please provide the requested details for ${g.referenceNumber}. Silence never counts as agreement that the issue is fixed.`,
          });

          if (g.priority === "URGENT" || g.priority === "HIGH" || g.citizenEngagement.reminderCount >= 2) {
            g.citizenEngagement.flaggedForHumanAttention = true;
            g.citizenEngagement.silenceReason =
              "Citizen has not replied after reminder(s); flagged for human attention. Case remains open.";
            g.needsHumanReview = true;
          }

          g.escalation.processedTriggers.push(triggerKey);
          g.statusHistory.push({
            previousStatus: g.status,
            newStatus: g.status,
            changedBy: null,
            changedByName: "Citizen Engagement Monitor",
            changedByRole: "SYSTEM",
            note: `Sent reminder #${g.citizenEngagement.reminderCount} to silent citizen.${g.citizenEngagement.flaggedForHumanAttention ? " Flagged urgent case for human attention." : ""} Silence never counts as agreement.`,
            timestamp: now,
          });
          await g.save();
          silentReminders.push(g.referenceNumber);
        }
      }
    }

    // 2. Check SLA Deadline Escalations (Extension 07)
    if (g.status === "DRAFT" || !g.dueAt) continue;

    if (now.getTime() > new Date(g.dueAt).getTime()) {
      const currentLevel = g.escalation?.level || 0;
      const triggerKey = `SLA_MISSED_L${currentLevel}_${new Date(g.dueAt).toISOString()}`;

      if ((g.escalation.processedTriggers || []).includes(triggerKey)) {
        continue; // Already processed this exact deadline trigger
      }

      g.escalation.processedTriggers.push(triggerKey);

      // Record missed deadline in deadlineHistory
      g.deadlineHistory.push({
        level: currentLevel,
        ownerRole: ROLE_BY_LEVEL[currentLevel] || "SENIOR_OFFICER",
        departmentName: g.assignedDepartmentName || "Department",
        deadline: g.dueAt,
        reason: `SLA deadline missed at ${ROLE_LABEL_BY_LEVEL[currentLevel] || "Senior Officer"} level`,
        setAt: g.originalSubmittedAt || g.createdAt,
        missedAt: now,
      });

      if (currentLevel < 2) {
        // Move up one level: Duty Officer (0) -> Supervisor (1) -> Senior Officer (2)
        const nextLevel = currentLevel + 1;
        const effective = resolveEffectiveRule(policyState, {
          categoryId: g.categoryId,
          category: g.category,
          taluka: g.taluka,
          description: g.description || g.complaint,
        });
        const escHours = effective?.escalation_hours?.[nextLevel - 1] || (nextLevel === 1 ? 24 : 12);
        const nextDue = new Date(now.getTime() + escHours * 60 * 60 * 1000);

        const prevStatus = g.status;
        g.escalation.isEscalated = true;
        g.escalation.level = nextLevel;
        g.escalation.ownerRole = ROLE_BY_LEVEL[nextLevel];
        g.escalation.escalatedAt = now;
        g.escalation.reason = `Missed ${ROLE_LABEL_BY_LEVEL[currentLevel]} deadline; escalated to ${ROLE_LABEL_BY_LEVEL[nextLevel]}.`;
        g.dueAt = nextDue;
        g.status = "ESCALATED";

        g.statusHistory.push({
          previousStatus: prevStatus,
          newStatus: "ESCALATED",
          changedBy: null,
          changedByName: "SLA Escalation Engine",
          changedByRole: "SYSTEM",
          note: `Missed ${ROLE_LABEL_BY_LEVEL[currentLevel]} deadline. Escalated to Level ${nextLevel} (${ROLE_LABEL_BY_LEVEL[nextLevel]}). Next deadline: ${nextDue.toISOString()}.`,
          timestamp: now,
        });

        try {
          await Notification.create({
            type: "NEW_GRIEVANCE",
            title: `SLA Escalation (Level ${nextLevel}): ${g.referenceNumber}`,
            message: `Moved to ${ROLE_LABEL_BY_LEVEL[nextLevel]} due to missed SLA deadline. New deadline: ${nextDue.toISOString().slice(0, 16)}.`,
            grievanceId: g._id,
            referenceNumber: g.referenceNumber,
            category: g.category || "OTHER",
            location: g.location || "",
            targetRoles: ["ADMIN"],
          });
        } catch {
          // non-blocking
        }
      } else {
        // Senior Officer missed deadline -> flag for human intervention
        g.escalation.needsHumanIntervention = true;
        g.needsHumanReview = true;
        g.status = "HUMAN_REVIEW";

        g.statusHistory.push({
          previousStatus: "ESCALATED",
          newStatus: "HUMAN_REVIEW",
          changedBy: null,
          changedByName: "SLA Escalation Engine",
          changedByRole: "SYSTEM",
          note: "Senior Officer missed final SLA deadline. Case flagged for mandatory human intervention.",
          timestamp: now,
        });
      }

      await g.save();
      escalatedCases.push({
        referenceNumber: g.referenceNumber,
        level: g.escalation.level,
        ownerRole: g.escalation.ownerRole,
        needsHumanIntervention: g.escalation.needsHumanIntervention,
        dueAt: g.dueAt,
      });
    }
  }

  return {
    evaluatedAt: now,
    escalatedCases,
    silentReminders,
  };
}

/**
 * Citizen disputes a resolution -> reopens the SAME grievance and escalates one level.
 */
export async function disputeGrievanceResolution(grievanceId, citizenId, reason) {
  const grievance = await Grievance.findById(grievanceId);
  if (!grievance) throw new Error("Grievance not found");

  if (String(grievance.citizenId) !== String(citizenId)) {
    throw new Error("Only the submitting citizen can dispute this resolution");
  }

  if (!["RESOLVED", "CLOSED"].includes(grievance.status)) {
    throw new Error(
      `Cannot dispute grievance in status ${grievance.status}. Disputes are only allowed after a resolution.`
    );
  }

  const now = await getSimulatedNow();
  const prevStatus = grievance.status;
  const currentLevel = grievance.escalation?.level || 0;
  const nextLevel = Math.min(2, currentLevel + 1);
  const triggerKey = `DISPUTE_${(grievance.disputeHistory || []).length + 1}`;

  const policyState = await getActivePolicyState();
  const effective = resolveEffectiveRule(policyState, {
    categoryId: grievance.categoryId,
    category: grievance.category,
    taluka: grievance.taluka,
    description: grievance.description || grievance.complaint,
  });
  const escHours = effective?.escalation_hours?.[Math.max(0, nextLevel - 1)] || 24;
  const nextDue = new Date(now.getTime() + escHours * 60 * 60 * 1000);

  // Preserve previous deadline in history
  if (grievance.dueAt) {
    grievance.deadlineHistory.push({
      level: currentLevel,
      ownerRole: ROLE_BY_LEVEL[currentLevel] || "DUTY_OFFICER",
      departmentName: grievance.assignedDepartmentName || "Department",
      deadline: grievance.dueAt,
      reason: `Closed/Resolved prior to citizen dispute`,
      setAt: grievance.originalSubmittedAt || grievance.createdAt,
      missedAt: null,
    });
  }

  grievance.disputeHistory.push({
    disputedBy: String(citizenId),
    reason: reason || "Citizen disputed resolution",
    disputedAt: now,
    reopenedFromStatus: prevStatus,
  });

  grievance.status = "ESCALATED";
  grievance.dueAt = nextDue;
  grievance.escalation.isEscalated = true;
  grievance.escalation.level = nextLevel;
  grievance.escalation.ownerRole = ROLE_BY_LEVEL[nextLevel];
  grievance.escalation.escalatedAt = now;
  grievance.escalation.reason = `Citizen dispute: ${reason || "Resolution disputed"}`;
  grievance.escalation.processedTriggers.push(triggerKey);

  grievance.statusHistory.push({
    previousStatus: prevStatus,
    newStatus: "ESCALATED",
    changedBy: null,
    changedByName: "Citizen Dispute",
    changedByRole: "CITIZEN",
    note: `Citizen disputed resolution (${reason || "Unsatisfactory fix"}). Reopened same case ${grievance.referenceNumber} and escalated to Level ${nextLevel} (${ROLE_LABEL_BY_LEVEL[nextLevel]}). Next deadline: ${nextDue.toISOString()}. Original submission age preserved.`,
    timestamp: now,
  });

  await grievance.save();
  return grievance;
}
