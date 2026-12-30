import crypto from "crypto";
import Grievance from "../models/Grievance.js";
import Notification from "../models/Notification.js";

/**
 * Extension 03: Department dependencies and hand-off loop detection.
 */

/**
 * Recompute task statuses based on dependencies.
 * Tasks with incomplete dependencies are BLOCKED; otherwise READY (if not already IN_PROGRESS/COMPLETED/ESCALATED).
 */
export function recomputeTaskDependencies(tasks) {
  const byId = new Map(tasks.map((t) => [t.taskId, t]));

  for (const task of tasks) {
    if (task.status === "COMPLETED" || task.status === "ESCALATED") continue;

    const deps = task.dependsOn || [];
    const hasIncompleteDep = deps.some((depId) => {
      const dep = byId.get(depId);
      return dep && dep.status !== "COMPLETED";
    });

    if (hasIncompleteDep) {
      task.status = "BLOCKED";
    } else if (task.status === "BLOCKED") {
      task.status = "READY";
    }
  }
  return tasks;
}

/**
 * Add linked tasks to a grievance.
 */
export async function addLinkedTasks(grievanceId, taskInputs, actorName = "Admin") {
  const grievance = await Grievance.findById(grievanceId);
  if (!grievance) throw new Error("Grievance not found");

  const existingCount = (grievance.tasks || []).length;
  const created = [];

  for (let i = 0; i < taskInputs.length; i++) {
    const input = taskInputs[i];
    const taskId = input.taskId || `T-${existingCount + i + 1}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
    const slaDays = Number(input.slaDays || 3);
    const deadline = input.deadline
      ? new Date(input.deadline)
      : new Date(Date.now() + slaDays * 24 * 60 * 60 * 1000);

    grievance.tasks.push({
      taskId,
      title: input.title,
      description: input.description || "",
      departmentId: input.departmentId,
      departmentName: input.departmentName,
      ownerName: input.ownerName || `${input.departmentName} - Duty Officer`,
      priority: input.priority || "MEDIUM",
      deadline,
      status: (input.dependsOn || []).length > 0 ? "BLOCKED" : "READY",
      dependsOn: input.dependsOn || [],
      transferHistory: [],
      loopDetected: false,
    });
    created.push(taskId);
  }

  recomputeTaskDependencies(grievance.tasks);

  grievance.statusHistory.push({
    previousStatus: grievance.status,
    newStatus: grievance.status,
    changedBy: null,
    changedByName: actorName,
    changedByRole: "ADMIN",
    note: `Created ${created.length} linked task(s): ${created.join(", ")}`,
    timestamp: new Date(),
  });

  await grievance.save();
  return grievance;
}

/**
 * Update a task's status (e.g. READY -> IN_PROGRESS -> COMPLETED) and unblock downstream tasks.
 */
export async function updateLinkedTaskStatus(grievanceId, taskId, newStatus, actorName = "Officer") {
  const grievance = await Grievance.findById(grievanceId);
  if (!grievance) throw new Error("Grievance not found");

  const task = grievance.tasks.find((t) => t.taskId === taskId);
  if (!task) throw new Error(`Task ${taskId} not found`);

  if (task.status === "BLOCKED" && newStatus !== "BLOCKED") {
    const blockingDeps = (task.dependsOn || []).filter((depId) => {
      const dep = grievance.tasks.find((t) => t.taskId === depId);
      return dep && dep.status !== "COMPLETED";
    });
    if (blockingDeps.length > 0) {
      throw new Error(
        `Task ${taskId} is BLOCKED waiting for prerequisite task(s): ${blockingDeps.join(", ")}`
      );
    }
  }

  const prev = task.status;
  task.status = newStatus;
  if (newStatus === "COMPLETED") {
    task.completedAt = new Date();
  }

  recomputeTaskDependencies(grievance.tasks);

  grievance.statusHistory.push({
    previousStatus: grievance.status,
    newStatus: grievance.status,
    changedBy: null,
    changedByName: actorName,
    changedByRole: "OFFICER",
    note: `Task ${taskId} (${task.title}) changed from ${prev} to ${newStatus}.`,
    timestamp: new Date(),
  });

  await grievance.save();
  return grievance;
}

/**
 * Transfer a task between departments. Detects unchanged A -> B -> A hand-off loops!
 */
export async function transferLinkedTask(
  grievanceId,
  taskId,
  { toDepartmentId, toDepartmentName, note = "", progressMade = false, transferredBy = "Officer" }
) {
  const grievance = await Grievance.findById(grievanceId);
  if (!grievance) throw new Error("Grievance not found");

  const task = grievance.tasks.find((t) => t.taskId === taskId);
  if (!task) throw new Error(`Task ${taskId} not found`);

  if (task.loopDetected) {
    return {
      loopDetected: true,
      stopped: true,
      grievance,
      message: `Transfers for task ${taskId} are already stopped due to a hand-off loop. Responsibility assigned to ${task.escalatedTo}.`,
    };
  }

  const fromDeptId = task.departmentId;
  const fromDeptName = task.departmentName;

  task.transferHistory.push({
    fromDepartmentId: fromDeptId,
    fromDepartmentName: fromDeptName,
    toDepartmentId,
    toDepartmentName,
    transferredBy,
    note,
    progressMade: Boolean(progressMade),
    timestamp: new Date(),
  });

  // Check for A -> B -> A (or bounce-back without progress)
  const unchangedTransfers = task.transferHistory.filter((t) => !t.progressMade);
  const visitedDepts = new Set(
    unchangedTransfers.flatMap((t) => [t.fromDepartmentId, t.toDepartmentId])
  );
  const isReturningToPreviousOwner = unchangedTransfers
    .slice(0, -1)
    .some((t) => t.fromDepartmentId === toDepartmentId);

  if (!progressMade && isReturningToPreviousOwner && visitedDepts.size >= 2) {
    // Loop detected! Stop transfer and alert Senior Officer / Coordination Cell
    task.loopDetected = true;
    task.loopStoppedAt = new Date();
    task.status = "ESCALATED";
    task.escalatedTo = "Senior Officer - District Grievance Coordination Cell (D020)";
    task.ownerName = task.escalatedTo;

    grievance.escalation.isEscalated = true;
    grievance.escalation.level = Math.max(grievance.escalation.level || 0, 2);
    grievance.escalation.ownerRole = "SENIOR_OFFICER";
    grievance.escalation.reason = `Hand-off loop detected on task ${taskId} (${fromDeptName} <-> ${toDepartmentName}) without progress.`;
    grievance.escalation.escalatedAt = new Date();

    grievance.statusHistory.push({
      previousStatus: grievance.status,
      newStatus: grievance.status,
      changedBy: null,
      changedByName: "Workflow Loop Guard",
      changedByRole: "SYSTEM",
      note: `Hand-off loop detected for task ${taskId} (${fromDeptId} -> ${toDepartmentId} without progress). Transfers stopped; Senior Officer alerted and assigned responsibility.`,
      timestamp: new Date(),
    });

    await grievance.save();

    try {
      await Notification.create({
        type: "NEW_GRIEVANCE",
        title: `Hand-off Loop Stopped: ${grievance.referenceNumber}`,
        message: `Task ${taskId} (${task.title}) bounced between ${fromDeptName} and ${toDepartmentName} without progress. Transfers stopped; Senior Officer responsibility assigned.`,
        grievanceId: grievance._id,
        referenceNumber: grievance.referenceNumber,
        category: grievance.category || "OTHER",
        location: grievance.location || "",
        needsHumanReview: true,
        targetRoles: ["ADMIN"],
      });
    } catch {
      // Non-blocking notification
    }

    return {
      loopDetected: true,
      stopped: true,
      grievance,
      message: `Hand-off loop detected (${fromDeptName} -> ${toDepartmentName} -> back). Transfers stopped and ${task.escalatedTo} alerted.`,
    };
  }

  // Normal transfer
  task.departmentId = toDepartmentId;
  task.departmentName = toDepartmentName;
  task.ownerName = `${toDepartmentName} - Duty Officer`;

  grievance.statusHistory.push({
    previousStatus: grievance.status,
    newStatus: grievance.status,
    changedBy: null,
    changedByName: transferredBy,
    changedByRole: "OFFICER",
    note: `Task ${taskId} transferred from ${fromDeptName} to ${toDepartmentName}${progressMade ? " (with progress)" : " (no progress noted)"}.`,
    timestamp: new Date(),
  });

  await grievance.save();
  return {
    loopDetected: false,
    stopped: false,
    grievance,
    message: `Task ${taskId} transferred to ${toDepartmentName}.`,
  };
}
