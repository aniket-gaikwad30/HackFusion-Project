import Grievance from "../models/Grievance.js";
import Notification from "../models/Notification.js";
import User from "../models/User.js";
import { getActivePolicyState, resolveEffectiveRule } from "./policyEngine.js";

/**
 * Extensions 05 & 07:
 * - Three-level escalation hierarchy:
 *   Level 1: Duty Officer (DUTY_OFFICER)
 *   Level 2: Supervisor (SUPERVISOR)
 *   Level 3: Senior Officer (SENIOR_OFFICER)
 *   Senior Officer deadline expiry -> HUMAN INTERVENTION (no Level 4)
 * - Citizen dispute reopens the SAME grievance (preserving original ID, age, evidence, officerHistory, deadlineHistory)
 * - Idempotent trigger processing via processedTriggers
 * - Simulated clock for deterministic SLA & escalation testing
 */

const ROLE_BY_LEVEL = {
  1: "DUTY_OFFICER",
  2: "SUPERVISOR",
  3: "SENIOR_OFFICER",
};

const ROLE_LABEL_BY_LEVEL = {
  1: "Duty Officer",
  2: "Supervisor",
  3: "Senior Officer",
};

function normalizeLevel(rawLevel) {
  if (!rawLevel || rawLevel < 1) return 1;
  if (rawLevel > 3) return 3;
  return rawLevel;
}

async function resolveEscalationAssignee(grievance, nextLevel) {
  const roleLabel = ROLE_LABEL_BY_LEVEL[nextLevel] || "Senior Officer";
  const deptName = grievance.assignedDepartmentName || "District Coordination";

  // Try to find an active staff member in MongoDB to notify/assign
  const staff = await User.findOne({
    role: nextLevel === 3 ? "ADMIN" : { $in: ["ADMIN", "OFFICER"] },
    isActive: { $ne: false },
  })
    .select("_id name role")
    .lean();

  return {
    officerId: staff?._id || grievance.assignedOfficer || null,
    officerName: staff ? `${staff.name} (${roleLabel})` : `${deptName} - ${roleLabel}`,
  };
}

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
export async function evaluateSlaAndSilentCitizens(filter = {}) {
  const policyState = await getActivePolicyState();
  const now = new Date(Date.now() + (policyState.simulatedClockOffsetMs || 0));

  const query = {
    status: { $nin: ["RESOLVED", "CLOSED", "REJECTED"] },
    ...filter,
  };

  const openGrievances = await Grievance.find(query);

  const escalatedCases = [];
  const silentReminders = [];

  for (const g of openGrievances) {
    // 1. Check Silent Citizens (Extension 05)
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
    // Do not auto-escalate past human intervention
    if (g.escalation?.needsHumanIntervention) continue;

    if (now.getTime() > new Date(g.dueAt).getTime()) {
      const currentLevel = normalizeLevel(g.escalation?.level);
      const triggerKey = `SLA_MISSED_L${currentLevel}_${new Date(g.dueAt).toISOString()}`;

      if ((g.escalation.processedTriggers || []).includes(triggerKey)) {
        continue; // Idempotent: already processed this exact deadline trigger
      }

      g.escalation.processedTriggers.push(triggerKey);

      // Record missed deadline in deadlineHistory (never overwrite)
      g.deadlineHistory.push({
        level: currentLevel,
        ownerRole: ROLE_BY_LEVEL[currentLevel],
        departmentName: g.assignedDepartmentName || "Department",
        deadline: g.dueAt,
        reason: `SLA deadline missed at Level ${currentLevel} (${ROLE_LABEL_BY_LEVEL[currentLevel]})`,
        setAt: g.originalSubmittedAt || g.createdAt,
        missedAt: now,
      });

      const prevStatus = g.status;

      if (currentLevel < 3) {
        // Escalate Level 1 (Duty Officer) -> Level 2 (Supervisor) -> Level 3 (Senior Officer)
        const nextLevel = currentLevel + 1;
        const effective = resolveEffectiveRule(policyState, {
          categoryId: g.categoryId,
          taluka: g.taluka,
        });
        const escHours = effective?.escalation_hours?.[nextLevel - 2] || (nextLevel === 2 ? 24 : 12);
        const nextDue = new Date(now.getTime() + escHours * 60 * 60 * 1000);
        const assignee = await resolveEscalationAssignee(g, nextLevel);

        g.officerHistory.push({
          level: nextLevel,
          ownerRole: ROLE_BY_LEVEL[nextLevel],
          officerId: assignee.officerId,
          officerName: assignee.officerName,
          reason: `Missed Level ${currentLevel} (${ROLE_LABEL_BY_LEVEL[currentLevel]}) deadline`,
          assignedAt: now,
        });

        g.assignedOfficer = assignee.officerId;
        g.escalation.isEscalated = true;
        g.escalation.level = nextLevel;
        g.escalation.ownerRole = ROLE_BY_LEVEL[nextLevel];
        g.escalation.escalatedAt = now;
        g.escalation.reason = `Missed ${ROLE_LABEL_BY_LEVEL[currentLevel]} deadline; escalated to Level ${nextLevel} (${ROLE_LABEL_BY_LEVEL[nextLevel]}).`;
        g.dueAt = nextDue;
        g.status = "ESCALATED";

        g.statusHistory.push({
          previousStatus: prevStatus,
          newStatus: "ESCALATED",
          changedBy: null,
          changedByName: "SLA Escalation Engine",
          changedByRole: "SYSTEM",
          note: `Missed Level ${currentLevel} (${ROLE_LABEL_BY_LEVEL[currentLevel]}) deadline. Escalated to Level ${nextLevel} (${ROLE_LABEL_BY_LEVEL[nextLevel]}: ${assignee.officerName}). Next deadline: ${nextDue.toISOString()}.`,
          timestamp: now,
        });

        try {
          await Notification.create({
            type: "NEW_GRIEVANCE",
            title: `SLA Escalation (Level ${nextLevel} - ${ROLE_LABEL_BY_LEVEL[nextLevel]}): ${g.referenceNumber}`,
            message: `Assigned to ${assignee.officerName} due to missed Level ${currentLevel} SLA deadline. Next deadline: ${nextDue.toISOString().slice(0, 16)}.`,
            grievanceId: g._id,
            referenceNumber: g.referenceNumber,
            category: g.category || "OTHER",
            location: g.location || "",
            needsHumanReview: false,
            targetRoles: ["ADMIN", "OFFICER"],
          });
        } catch {
          // non-blocking
        }
      } else {
        // Level 3 (Senior Officer) missed deadline -> flag for HUMAN INTERVENTION (do NOT create Level 4)
        g.escalation.isEscalated = true;
        g.escalation.level = 3;
        g.escalation.ownerRole = "SENIOR_OFFICER";
        g.escalation.needsHumanIntervention = true;
        g.needsHumanReview = true;
        g.status = "HUMAN_REVIEW";

        g.statusHistory.push({
          previousStatus: prevStatus,
          newStatus: "HUMAN_REVIEW",
          changedBy: null,
          changedByName: "SLA Escalation Engine",
          changedByRole: "SYSTEM",
          note: "Level 3 (Senior Officer) missed final SLA deadline. Case flagged for MANDATORY HUMAN INTERVENTION (no Level 4).",
          timestamp: now,
        });

        try {
          await Notification.create({
            type: "NEW_GRIEVANCE",
            title: `HUMAN INTERVENTION REQUIRED: ${g.referenceNumber}`,
            message: `Senior Officer missed final SLA deadline for ${g.referenceNumber}. Manual administrator decision required.`,
            grievanceId: g._id,
            referenceNumber: g.referenceNumber,
            category: g.category || "OTHER",
            location: g.location || "",
            needsHumanReview: true,
            targetRoles: ["ADMIN"],
          });
        } catch {
          // non-blocking
        }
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
 * Citizen disputes a resolved grievance -> reopens the SAME grievance and escalates to Supervisor (Level 2) or Senior Officer (Level 3).
 * Preserves original ID, submission age, evidence, officerHistory, and deadlineHistory.
 */
export async function disputeGrievanceResolution(
  grievanceId,
  citizenId,
  reason,
  supportingEvidence = []
) {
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
  const currentLevel = normalizeLevel(grievance.escalation?.level);
  const nextLevel = Math.min(3, currentLevel + 1);
  const triggerKey = `DISPUTE_${(grievance.disputeHistory || []).length + 1}_${prevStatus}`;

  if ((grievance.escalation?.processedTriggers || []).includes(triggerKey)) {
    return grievance;
  }

  const policyState = await getActivePolicyState();
  const effective = resolveEffectiveRule(policyState, {
    categoryId: grievance.categoryId,
    taluka: grievance.taluka,
  });
  const escHours = effective?.escalation_hours?.[Math.max(0, nextLevel - 2)] || 24;
  const nextDue = new Date(now.getTime() + escHours * 60 * 60 * 1000);
  const assignee = await resolveEscalationAssignee(grievance, nextLevel);

  // Preserve previous deadline in history
  if (grievance.dueAt) {
    grievance.deadlineHistory.push({
      level: currentLevel,
      ownerRole: ROLE_BY_LEVEL[currentLevel],
      departmentName: grievance.assignedDepartmentName || "Department",
      deadline: grievance.dueAt,
      reason: `Closed/Resolved prior to citizen dispute`,
      setAt: grievance.originalSubmittedAt || grievance.createdAt,
      missedAt: null,
    });
  }

  const evidenceList = Array.isArray(supportingEvidence)
    ? supportingEvidence.filter(Boolean).map(String)
    : supportingEvidence
      ? [String(supportingEvidence)]
      : [];

  grievance.disputeHistory.push({
    disputedBy: String(citizenId),
    reason: reason || "Citizen disputed resolution",
    supportingEvidence: evidenceList,
    disputedAt: now,
    reopenedFromStatus: prevStatus,
  });

  grievance.officerHistory.push({
    level: nextLevel,
    ownerRole: ROLE_BY_LEVEL[nextLevel],
    officerId: assignee.officerId,
    officerName: assignee.officerName,
    reason: `Citizen disputed resolution: ${reason || "Unsatisfactory fix"}`,
    assignedAt: now,
  });

  grievance.assignedOfficer = assignee.officerId;
  grievance.status = "ESCALATED";
  grievance.dueAt = nextDue;
  grievance.escalation.isEscalated = true;
  grievance.escalation.level = nextLevel;
  grievance.escalation.ownerRole = ROLE_BY_LEVEL[nextLevel];
  grievance.escalation.escalatedAt = now;
  grievance.escalation.needsHumanIntervention = false;
  grievance.escalation.reason = `Citizen dispute: ${reason || "Resolution disputed"}`;
  grievance.escalation.processedTriggers.push(triggerKey);

  grievance.statusHistory.push({
    previousStatus: prevStatus,
    newStatus: "ESCALATED",
    changedBy: null,
    changedByName: "Citizen Dispute",
    changedByRole: "CITIZEN",
    note: `Citizen disputed resolution (${reason || "Unsatisfactory fix"}). Reopened same case ${grievance.referenceNumber} and escalated to Level ${nextLevel} (${ROLE_LABEL_BY_LEVEL[nextLevel]}: ${assignee.officerName}). Next deadline: ${nextDue.toISOString()}. Original submission age preserved.`,
    timestamp: now,
  });

  await grievance.save();

  try {
    await Notification.create({
      type: "NEW_GRIEVANCE",
      title: `Disputed & Reopened (Level ${nextLevel} - ${ROLE_LABEL_BY_LEVEL[nextLevel]}): ${grievance.referenceNumber}`,
      message: `Citizen disputed resolution. Reopened same grievance and assigned to ${assignee.officerName}. Next deadline: ${nextDue.toISOString().slice(0, 16)}.`,
      grievanceId: grievance._id,
      referenceNumber: grievance.referenceNumber,
      category: grievance.category || "OTHER",
      location: grievance.location || "",
      targetRoles: ["ADMIN", "OFFICER"],
    });
  } catch {
    // non-blocking
  }

  return grievance;
}

/**
 * Record an authorised administrator's manual decision for a case flagged for Human Intervention.
 */
export async function recordHumanInterventionDecision(
  grievanceId,
  { decision, note, adminUser, nextDeadlineHours = 24 }
) {
  const grievance = await Grievance.findById(grievanceId);
  if (!grievance) throw new Error("Grievance not found");

  if (!note || !String(note).trim()) {
    throw new Error("A manual decision note is required");
  }

  const now = await getSimulatedNow();
  const prevStatus = grievance.status;

  if (decision === "RESOLVE") {
    grievance.status = "RESOLVED";
    grievance.repairedAt = now;
    grievance.escalation.needsHumanIntervention = false;
    grievance.needsHumanReview = false;
    grievance.resolution = {
      summary: String(note).trim(),
      resolvedBy: adminUser?._id || null,
      resolvedAt: now,
    };
  } else {
    // KEEP_OPEN or REASSIGN
    grievance.status = "ESCALATED";
    grievance.escalation.needsHumanIntervention = false;
    grievance.needsHumanReview = false;
    grievance.dueAt = new Date(
      now.getTime() + Math.max(1, Number(nextDeadlineHours || 24)) * 60 * 60 * 1000
    );
  }

  grievance.statusHistory.push({
    previousStatus: prevStatus,
    newStatus: grievance.status,
    changedBy: adminUser?._id || null,
    changedByName: adminUser?.name || "Administrator",
    changedByRole: "ADMIN",
    note: `Human Intervention Decision (${decision}): ${String(note).trim()}`,
    timestamp: now,
  });

  await grievance.save();
  return grievance;
}
