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

  let staff = null;

  const excludeId = grievance.assignedOfficer ? { _id: { $ne: grievance.assignedOfficer } } : {};

  if (nextLevel === 2) {
    // Supervisor: prefer a DIFFERENT active OFFICER in the same department
    if (grievance.assignedDepartment) {
      staff = await User.findOne({
        role: "OFFICER",
        department: grievance.assignedDepartment,
        isActive: { $ne: false },
        ...excludeId,
      })
        .select("_id name role")
        .lean();
    }
    // Otherwise pick a different active ADMIN (Supervisor role)
    if (!staff) {
      staff = await User.findOne({
        role: "ADMIN",
        isActive: { $ne: false },
        ...excludeId,
      })
        .select("_id name role")
        .lean();
    }
    // Otherwise pick any other active OFFICER so deadline expiry always moves to another officer
    if (!staff) {
      staff = await User.findOne({
        role: "OFFICER",
        isActive: { $ne: false },
        ...excludeId,
      })
        .select("_id name role")
        .lean();
    }
    // Final fallback only if literally one active officer exists in the entire system
    if (!staff && grievance.assignedDepartment) {
      staff = await User.findOne({
        role: "OFFICER",
        department: grievance.assignedDepartment,
        isActive: { $ne: false },
      })
        .select("_id name role")
        .lean();
    }
  } else if (nextLevel === 3) {
    // Senior Officer: prefer a DIFFERENT active ADMIN
    staff = await User.findOne({
      role: "ADMIN",
      isActive: { $ne: false },
      ...excludeId,
    })
      .select("_id name role")
      .lean();

    if (!staff) {
      staff = await User.findOne({
        role: "ADMIN",
        isActive: { $ne: false },
      })
        .select("_id name role")
        .lean();
    }
  }

  if (!staff) {
    return {
      eligible: false,
      officerId: null,
      officerName: `No eligible ${roleLabel} (${deptName})`,
    };
  }

  return {
    eligible: true,
    officerId: staff._id,
    officerName: `${staff.name} (${roleLabel})`,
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

        if (!assignee.eligible) {
          // No eligible officer exists -> flag for administrative intervention instead of assigning incorrectly
          const atomicFlagged = await Grievance.findOneAndUpdate(
            {
              _id: g._id,
              "escalation.processedTriggers": { $ne: triggerKey },
            },
            {
              $push: {
                "escalation.processedTriggers": triggerKey,
                deadlineHistory: {
                  level: currentLevel,
                  ownerRole: ROLE_BY_LEVEL[currentLevel],
                  departmentName: g.assignedDepartmentName || "Department",
                  deadline: g.dueAt,
                  reason: `SLA deadline missed at Level ${currentLevel}; no eligible Level ${nextLevel} officer found`,
                  setAt: g.originalSubmittedAt || g.createdAt,
                  missedAt: now,
                },
                statusHistory: {
                  previousStatus: prevStatus,
                  newStatus: "HUMAN_REVIEW",
                  changedBy: null,
                  changedByName: "SLA Escalation Engine",
                  changedByRole: "SYSTEM",
                  note: `Missed Level ${currentLevel} deadline, and no eligible ${ROLE_LABEL_BY_LEVEL[nextLevel]} exists. Flagged for administrative intervention.`,
                  timestamp: now,
                },
              },
              $set: {
                "escalation.isEscalated": true,
                "escalation.needsHumanIntervention": true,
                "escalation.reason": `No eligible ${ROLE_LABEL_BY_LEVEL[nextLevel]} available for escalation`,
                needsHumanReview: true,
                status: "HUMAN_REVIEW",
              },
            },
            { returnDocument: "after" }
          );
          if (atomicFlagged) {
            escalatedCases.push({
              referenceNumber: atomicFlagged.referenceNumber,
              level: atomicFlagged.escalation.level,
              ownerRole: atomicFlagged.escalation.ownerRole,
              needsHumanIntervention: true,
              dueAt: atomicFlagged.dueAt,
            });
          }
          continue;
        }

        const updatedDoc = await Grievance.findOneAndUpdate(
          {
            _id: g._id,
            "escalation.processedTriggers": { $ne: triggerKey },
          },
          {
            $push: {
              "escalation.processedTriggers": triggerKey,
              deadlineHistory: {
                level: currentLevel,
                ownerRole: ROLE_BY_LEVEL[currentLevel],
                departmentName: g.assignedDepartmentName || "Department",
                deadline: g.dueAt,
                reason: `SLA deadline missed at Level ${currentLevel} (${ROLE_LABEL_BY_LEVEL[currentLevel]})`,
                setAt: g.originalSubmittedAt || g.createdAt,
                missedAt: now,
              },
              officerHistory: {
                level: nextLevel,
                ownerRole: ROLE_BY_LEVEL[nextLevel],
                officerId: assignee.officerId,
                officerName: assignee.officerName,
                reason: `Missed Level ${currentLevel} (${ROLE_LABEL_BY_LEVEL[currentLevel]}) deadline`,
                assignedAt: now,
              },
              statusHistory: {
                previousStatus: prevStatus,
                newStatus: "ESCALATED",
                changedBy: null,
                changedByName: "SLA Escalation Engine",
                changedByRole: "SYSTEM",
                note: `Missed Level ${currentLevel} (${ROLE_LABEL_BY_LEVEL[currentLevel]}) deadline. Escalated to Level ${nextLevel} (${ROLE_LABEL_BY_LEVEL[nextLevel]}: ${assignee.officerName}). Next deadline: ${nextDue.toISOString()}.`,
                timestamp: now,
              },
            },
            $set: {
              assignedOfficer: assignee.officerId,
              "escalation.isEscalated": true,
              "escalation.level": nextLevel,
              "escalation.ownerRole": ROLE_BY_LEVEL[nextLevel],
              "escalation.escalatedAt": now,
              "escalation.reason": `Missed ${ROLE_LABEL_BY_LEVEL[currentLevel]} deadline; escalated to Level ${nextLevel} (${ROLE_LABEL_BY_LEVEL[nextLevel]}).`,
              dueAt: nextDue,
              status: "ESCALATED",
            },
          },
          { returnDocument: "after" }
        );

        if (!updatedDoc) continue; // Another concurrent worker already processed this trigger

        try {
          await Notification.create({
            type: "SLA_ESCALATION",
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

        escalatedCases.push({
          referenceNumber: updatedDoc.referenceNumber,
          level: updatedDoc.escalation.level,
          ownerRole: updatedDoc.escalation.ownerRole,
          needsHumanIntervention: updatedDoc.escalation.needsHumanIntervention,
          dueAt: updatedDoc.dueAt,
        });
      } else {
        // Level 3 (Senior Officer) missed deadline -> flag for HUMAN INTERVENTION (do NOT create Level 4)
        const updatedDoc = await Grievance.findOneAndUpdate(
          {
            _id: g._id,
            "escalation.processedTriggers": { $ne: triggerKey },
          },
          {
            $push: {
              "escalation.processedTriggers": triggerKey,
              deadlineHistory: {
                level: currentLevel,
                ownerRole: ROLE_BY_LEVEL[currentLevel],
                departmentName: g.assignedDepartmentName || "Department",
                deadline: g.dueAt,
                reason: `SLA deadline missed at Level ${currentLevel} (${ROLE_LABEL_BY_LEVEL[currentLevel]})`,
                setAt: g.originalSubmittedAt || g.createdAt,
                missedAt: now,
              },
              statusHistory: {
                previousStatus: prevStatus,
                newStatus: "HUMAN_REVIEW",
                changedBy: null,
                changedByName: "SLA Escalation Engine",
                changedByRole: "SYSTEM",
                note: "Level 3 (Senior Officer) missed final SLA deadline. Case flagged for MANDATORY HUMAN INTERVENTION (no Level 4).",
                timestamp: now,
              },
            },
            $set: {
              "escalation.isEscalated": true,
              "escalation.level": 3,
              "escalation.ownerRole": "SENIOR_OFFICER",
              "escalation.needsHumanIntervention": true,
              needsHumanReview: true,
              status: "HUMAN_REVIEW",
            },
          },
          { returnDocument: "after" }
        );

        if (!updatedDoc) continue;

        try {
          await Notification.create({
            type: "HUMAN_INTERVENTION",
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

        escalatedCases.push({
          referenceNumber: updatedDoc.referenceNumber,
          level: updatedDoc.escalation.level,
          ownerRole: updatedDoc.escalation.ownerRole,
          needsHumanIntervention: updatedDoc.escalation.needsHumanIntervention,
          dueAt: updatedDoc.dueAt,
        });
      }
    }

    // 3. Check overdue linked tasks: if a task deadline passed, reassign to another officer
    const openTasks = (g.tasks || []).filter(
      (t) => t.status !== "COMPLETED" && t.deadline && now.getTime() > new Date(t.deadline).getTime()
    );
    for (const task of openTasks) {
      const taskTriggerKey = `TASK_MISSED_${task.taskId}_${new Date(task.deadline).toISOString()}`;
      if ((g.escalation?.processedTriggers || []).includes(taskTriggerKey)) continue;

      const otherOfficer = await User.findOne({
        role: { $in: ["OFFICER", "ADMIN"] },
        isActive: { $ne: false },
        name: { $ne: task.ownerName },
      })
        .select("_id name role")
        .lean();

      if (!otherOfficer) continue;

      const prevOwner = task.ownerName || task.departmentName;
      const newOwnerName = `${otherOfficer.name} (${otherOfficer.role === "ADMIN" ? "Senior Officer" : "Reassigned Officer"})`;
      const newDeadline = new Date(now.getTime() + 24 * 60 * 60 * 1000);

      await Grievance.findOneAndUpdate(
        {
          _id: g._id,
          "escalation.processedTriggers": { $ne: taskTriggerKey },
          "tasks.taskId": task.taskId,
        },
        {
          $push: {
            "escalation.processedTriggers": taskTriggerKey,
            "tasks.$.transferHistory": {
              fromDepartmentId: task.departmentId,
              fromDepartmentName: `${task.departmentName} (${prevOwner})`,
              toDepartmentId: task.departmentId,
              toDepartmentName: `${task.departmentName} (${newOwnerName})`,
              transferredBy: "SLA Task Monitor",
              note: "Task deadline expired; automatically reassigned to another officer.",
              progressMade: false,
              timestamp: now,
            },
            statusHistory: {
              previousStatus: g.status,
              newStatus: g.status,
              changedBy: null,
              changedByName: "SLA Task Monitor",
              changedByRole: "SYSTEM",
              note: `Task ${task.taskId} (${task.title}) deadline expired. Reassigned from ${prevOwner} to ${newOwnerName}. New deadline: ${newDeadline.toISOString()}.`,
              timestamp: now,
            },
          },
          $set: {
            "tasks.$.ownerName": newOwnerName,
            "tasks.$.deadline": newDeadline,
            "tasks.$.status": "ESCALATED",
          },
        },
        { returnDocument: "after" }
      );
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

  const evidenceList = Array.isArray(supportingEvidence)
    ? supportingEvidence.filter(Boolean).map(String)
    : supportingEvidence
      ? [String(supportingEvidence)]
      : [];

  const updateOps = {
    $push: {
      "escalation.processedTriggers": triggerKey,
      disputeHistory: {
        disputedBy: String(citizenId),
        reason: reason || "Citizen disputed resolution",
        supportingEvidence: evidenceList,
        disputedAt: now,
        reopenedFromStatus: prevStatus,
      },
      ...(grievance.dueAt
        ? {
            deadlineHistory: {
              level: currentLevel,
              ownerRole: ROLE_BY_LEVEL[currentLevel],
              departmentName: grievance.assignedDepartmentName || "Department",
              deadline: grievance.dueAt,
              reason: "Closed/Resolved prior to citizen dispute",
              setAt: grievance.originalSubmittedAt || grievance.createdAt,
              missedAt: null,
            },
          }
        : {}),
      ...(assignee.eligible
        ? {
            officerHistory: {
              level: nextLevel,
              ownerRole: ROLE_BY_LEVEL[nextLevel],
              officerId: assignee.officerId,
              officerName: assignee.officerName,
              reason: `Citizen disputed resolution: ${reason || "Unsatisfactory fix"}`,
              assignedAt: now,
            },
          }
        : {}),
      statusHistory: {
        previousStatus: prevStatus,
        newStatus: assignee.eligible ? "ESCALATED" : "HUMAN_REVIEW",
        changedBy: null,
        changedByName: "Citizen Dispute",
        changedByRole: "CITIZEN",
        note: assignee.eligible
          ? `Citizen disputed resolution (${reason || "Unsatisfactory fix"}). Reopened same case ${grievance.referenceNumber} and escalated to Level ${nextLevel} (${ROLE_LABEL_BY_LEVEL[nextLevel]}: ${assignee.officerName}). Next deadline: ${nextDue.toISOString()}. Original submission age preserved.`
          : `Citizen disputed resolution (${reason || "Unsatisfactory fix"}). No eligible ${ROLE_LABEL_BY_LEVEL[nextLevel]} found; flagged for administrative intervention.`,
        timestamp: now,
      },
    },
    $set: {
      assignedOfficer: assignee.eligible ? assignee.officerId : grievance.assignedOfficer,
      status: assignee.eligible ? "ESCALATED" : "HUMAN_REVIEW",
      dueAt: nextDue,
      "escalation.isEscalated": true,
      "escalation.level": assignee.eligible ? nextLevel : currentLevel,
      "escalation.ownerRole": assignee.eligible
        ? ROLE_BY_LEVEL[nextLevel]
        : ROLE_BY_LEVEL[currentLevel],
      "escalation.escalatedAt": now,
      "escalation.needsHumanIntervention": !assignee.eligible,
      needsHumanReview: !assignee.eligible,
      "escalation.reason": `Citizen dispute: ${reason || "Resolution disputed"}`,
    },
  };

  const updated = await Grievance.findOneAndUpdate(
    {
      _id: grievance._id,
      citizenId: String(citizenId),
      status: { $in: ["RESOLVED", "CLOSED"] },
      "escalation.processedTriggers": { $ne: triggerKey },
    },
    updateOps,
    { returnDocument: "after" }
  );

  if (!updated) {
    return Grievance.findById(grievance._id);
  }

  try {
    await Notification.create({
      type: assignee.eligible ? "DISPUTE_REOPENED" : "HUMAN_INTERVENTION",
      title: assignee.eligible
        ? `Disputed & Reopened (Level ${nextLevel} - ${ROLE_LABEL_BY_LEVEL[nextLevel]}): ${grievance.referenceNumber}`
        : `Disputed — Admin Intervention Required: ${grievance.referenceNumber}`,
      message: assignee.eligible
        ? `Citizen disputed resolution. Reopened same grievance and assigned to ${assignee.officerName}. Next deadline: ${nextDue.toISOString().slice(0, 16)}.`
        : `Citizen disputed resolution, and no eligible ${ROLE_LABEL_BY_LEVEL[nextLevel]} was available. Manual admin assignment required.`,
      grievanceId: grievance._id,
      referenceNumber: grievance.referenceNumber,
      category: grievance.category || "OTHER",
      location: grievance.location || "",
      needsHumanReview: !assignee.eligible,
      targetRoles: ["ADMIN", "OFFICER"],
    });
  } catch {
    // non-blocking
  }

  return updated;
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

let slaSchedulerTimer = null;
let slaSchedulerRunning = false;

/**
 * Start backend scheduled SLA monitoring (idempotent across overlapping ticks & restarts).
 */
export function startSlaScheduler(intervalMs = Number(process.env.SLA_POLL_INTERVAL_MS || 60000)) {
  if (slaSchedulerTimer) return slaSchedulerTimer;

  const runTick = async () => {
    if (slaSchedulerRunning) return;
    slaSchedulerRunning = true;
    try {
      const result = await evaluateSlaAndSilentCitizens({ isDemo: { $ne: true } });
      if (result.escalatedCases.length > 0 || result.silentReminders.length > 0) {
        console.log(
          `[SLA Scheduler] Escalated: ${result.escalatedCases.length}, Reminders: ${result.silentReminders.length}`
        );
      }
    } catch (err) {
      console.error("[SLA Scheduler] Tick failed:", err.message);
    } finally {
      slaSchedulerRunning = false;
    }
  };

  // Run once shortly after startup, then periodically
  setTimeout(runTick, 5000);
  slaSchedulerTimer = setInterval(runTick, Math.max(10000, intervalMs));
  if (typeof slaSchedulerTimer.unref === "function") {
    slaSchedulerTimer.unref();
  }
  return slaSchedulerTimer;
}
