import express from "express";
import crypto from "crypto";
import mongoose from "mongoose";
import { requireAuth } from "../middleware/authMiddleware.js";
import { requireAdmin, requireOfficerOrAdmin } from "../middleware/adminMiddleware.js";
import Grievance from "../models/Grievance.js";
import PreventiveInspection from "../models/PreventiveInspection.js";
import User from "../models/User.js";
import {
  getActivePolicyState,
  applyLivePolicyUpdate,
  resetPolicyToV1,
  resolveEffectiveRule,
} from "../services/policyEngine.js";
import {
  scanForAdversarialInputs,
  buildPublicSafeTrace,
} from "../services/securityGuard.js";
import {
  addLinkedTasks,
  updateLinkedTaskStatus,
  transferLinkedTask,
} from "../services/taskOrchestrator.js";
import {
  verifyFieldRepair,
  reviewFieldVerification,
} from "../services/evidenceVerifier.js";
import { analyzeRecurringHotspots } from "../services/hotspotAnalyzer.js";
import {
  getSimulatedNow,
  advanceSimulatedClock,
  resetSimulatedClock,
  evaluateSlaAndSilentCitizens,
  disputeGrievanceResolution,
} from "../services/slaClockService.js";
import { seedSyntheticDemoScenarios } from "../services/demoSeeder.js";

const router = express.Router();

// =========================================================
// CITIZEN & SHARED ROUTES (requireAuth)
// =========================================================

// Extension 01: Get active policy, schema fields & simulated clock
router.get("/policy/active", requireAuth, async (req, res) => {
  try {
    const state = await getActivePolicyState();
    const simulatedNow = await getSimulatedNow();
    return res.json({
      activeVersion: state.activeVersion,
      categories: state.categories,
      fields: state.fields,
      departments: state.departments,
      appliedUpdates: state.appliedUpdates,
      rejectedUpdates: state.rejectedUpdates,
      simulatedNow,
      simulatedClockOffsetMs: state.simulatedClockOffsetMs || 0,
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Extension 05: List citizen's unfinished drafts
router.get("/grievances/drafts", requireAuth, async (req, res) => {
  try {
    const drafts = await Grievance.find({
      citizenId: req.userId,
      status: "DRAFT",
    })
      .sort({ updatedAt: -1 })
      .lean();
    return res.json(drafts);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Extension 05: Save/resume draft OR idempotent direct/offline-retry submission
router.post("/grievances/submit-idempotent", requireAuth, async (req, res) => {
  try {
    const {
      clientRequestId,
      complaint,
      category,
      categoryId,
      description,
      location,
      taluka = "Nanded",
      customFields = {},
      isDraft = false,
      draftId = null,
    } = req.body || {};

    if (!description && !complaint) {
      return res.status(400).json({ message: "Complaint description is required" });
    }

    // 1. Idempotency check by clientRequestId (prevents duplicate grievances on retry)
    if (clientRequestId) {
      const existing = await Grievance.findOne({
        citizenId: req.userId,
        clientRequestId: String(clientRequestId),
      });
      if (existing) {
        return res.json({
          deduplicated: true,
          message: "Retry matched existing grievance; no duplicate reference number created.",
          grievance: existing,
        });
      }
    }

    // 2. Scan for adversarial input (Extension 02)
    const scan = scanForAdversarialInputs(
      `${complaint || ""} ${description || ""}`,
      "CITIZEN_COMPLAINT"
    );

    // 3. Resolve active policy rule (Extension 01)
    const policyState = await getActivePolicyState();
    const effective = resolveEffectiveRule(policyState, {
      categoryId,
      category,
      taluka,
      description: description || complaint,
    });

    const now = await getSimulatedNow();
    const slaDays = effective?.sla_days || 5;
    const dueAt = new Date(now.getTime() + slaDays * 24 * 60 * 60 * 1000);

    const missingFields = (effective?.required_fields || []).filter(
      (f) =>
        customFields[f.field_id] === undefined ||
        customFields[f.field_id] === null ||
        String(customFields[f.field_id]).trim() === ""
    );

    const citizen = await User.findById(req.userId).select("name role").lean();
    const nextStatus = isDraft
      ? "DRAFT"
      : effective?.require_review || effective?.sensitive
        ? "HUMAN_REVIEW"
        : "SUBMITTED";

    // Update existing draft if draftId provided
    if (draftId && mongoose.isValidObjectId(draftId)) {
      const existingDraft = await Grievance.findOne({
        _id: draftId,
        citizenId: req.userId,
        status: "DRAFT",
      });
      if (existingDraft) {
        existingDraft.complaint = complaint || existingDraft.complaint;
        existingDraft.description = description || existingDraft.description;
        existingDraft.location = location || existingDraft.location;
        existingDraft.locationKey = (location || existingDraft.location || "").trim().toLowerCase();
        existingDraft.taluka = taluka;
        existingDraft.category = effective?.category || existingDraft.category;
        existingDraft.categoryId = effective?.category_id || existingDraft.categoryId;
        existingDraft.subcategory = effective?.subcategory || existingDraft.subcategory;
        existingDraft.assignedDepartmentCode = effective?.department_id || "";
        existingDraft.assignedDepartmentName = effective?.department_name || "";
        existingDraft.policyVersion = policyState.activeVersion;
        existingDraft.slaDays = slaDays;
        existingDraft.customFields = { ...(existingDraft.customFields || {}), ...customFields };
        existingDraft.missingFields = missingFields;
        existingDraft.status = nextStatus;
        if (!isDraft) {
          existingDraft.originalSubmittedAt = now;
          existingDraft.dueAt = dueAt;
          if (clientRequestId) existingDraft.clientRequestId = String(clientRequestId);
        }
        if (scan.hasAdversarialInput) {
          existingDraft.securityAuditLogs.push(...scan.detections);
        }
        existingDraft.statusHistory.push({
          previousStatus: "DRAFT",
          newStatus: nextStatus,
          changedBy: req.userId,
          changedByName: citizen?.name || "Citizen",
          changedByRole: "CITIZEN",
          note: isDraft ? "Draft saved for later resumption" : "Resumed draft submitted",
          timestamp: now,
        });
        await existingDraft.save();
        return res.json({ deduplicated: false, grievance: existingDraft });
      }
    }

    const created = await Grievance.create({
      referenceNumber: "GRV-" + crypto.randomUUID().slice(0, 8).toUpperCase(),
      citizenId: req.userId,
      clientRequestId: clientRequestId ? String(clientRequestId) : null,
      complaint: complaint || description,
      description: description || complaint,
      category: effective?.category || category || "OTHER",
      categoryId: effective?.category_id || categoryId || "",
      subcategory: effective?.subcategory || "",
      location: location || "Nanded",
      locationKey: (location || "Nanded").trim().toLowerCase(),
      taluka,
      policyVersion: policyState.activeVersion,
      assignedDepartmentCode: effective?.department_id || "",
      assignedDepartmentName: effective?.department_name || "",
      slaDays,
      originalSubmittedAt: isDraft ? null : now,
      dueAt: isDraft ? null : dueAt,
      sensitive: Boolean(effective?.sensitive),
      identityProtected: Boolean(effective?.identity_hiding || effective?.sensitive),
      needsHumanReview: Boolean(effective?.require_review || effective?.sensitive),
      priority: effective?.default_priority === "CRITICAL" ? "URGENT" : effective?.default_priority || "MEDIUM",
      customFields,
      missingFields,
      securityAuditLogs: scan.detections,
      status: nextStatus,
      statusHistory: [
        {
          previousStatus: "NEW",
          newStatus: nextStatus,
          changedBy: req.userId,
          changedByName: citizen?.name || "Citizen",
          changedByRole: "CITIZEN",
          note: isDraft
            ? "Unfinished report saved as draft."
            : `Submitted under ${policyState.activeVersion} (${effective?.department_name || "Department"}, ${slaDays}d SLA).${scan.hasAdversarialInput ? " Adversarial instructions were ignored & logged." : ""}`,
          timestamp: now,
        },
      ],
    });

    return res.status(201).json({ deduplicated: false, grievance: created });
  } catch (err) {
    // Handle race-condition duplicate key on (citizenId, clientRequestId)
    if (err.code === 11000 && req.body?.clientRequestId) {
      const existing = await Grievance.findOne({
        citizenId: req.userId,
        clientRequestId: String(req.body.clientRequestId),
      });
      if (existing) {
        return res.json({
          deduplicated: true,
          message: "Retry matched existing grievance; no duplicate reference number created.",
          grievance: existing,
        });
      }
    }
    return res.status(500).json({ message: err.message });
  }
});

// Extension 01: Citizen submits ONLY the missing fields on an open case
router.patch("/grievances/:id/missing-fields", requireAuth, async (req, res) => {
  try {
    const grievance = await Grievance.findOne({
      _id: req.params.id,
      citizenId: req.userId,
    });
    if (!grievance) return res.status(404).json({ message: "Grievance not found" });

    const answers = req.body?.answers || {};
    const merged = { ...(grievance.customFields || {}), ...answers };
    grievance.customFields = merged;
    grievance.markModified("customFields");

    grievance.missingFields = (grievance.missingFields || []).filter(
      (f) =>
        merged[f.field_id] === undefined ||
        merged[f.field_id] === null ||
        String(merged[f.field_id]).trim() === ""
    );

    if (grievance.citizenEngagement) {
      grievance.citizenEngagement.flaggedForHumanAttention = false;
      grievance.citizenEngagement.silenceReason = "";
    }

    grievance.statusHistory.push({
      previousStatus: grievance.status,
      newStatus: grievance.status,
      changedBy: req.userId,
      changedByName: "Citizen",
      changedByRole: "CITIZEN",
      note: `Citizen provided missing details (${Object.keys(answers).join(", ")}) without restarting case.`,
      timestamp: new Date(),
    });

    await grievance.save();
    return res.json(grievance);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Extension 07: Citizen disputes a resolution (reopens same case & escalates)
router.post("/grievances/:id/dispute", requireAuth, async (req, res) => {
  try {
    const grievance = await disputeGrievanceResolution(
      req.params.id,
      req.userId,
      req.body?.reason
    );
    return res.json(grievance);
  } catch (err) {
    return res.status(400).json({ message: err.message });
  }
});

// Extension 02: Public-safe trace with identity protection
router.get("/grievances/:id/public-trace", requireAuth, async (req, res) => {
  try {
    const grievance = await Grievance.findById(req.params.id);
    if (!grievance) return res.status(404).json({ message: "Grievance not found" });
    return res.json(buildPublicSafeTrace(grievance));
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// =========================================================
// ADMIN / OFFICER ROUTES (requireAuth + requireAdmin)
// =========================================================

// Extension 01: Apply policy & schema update live (V2, V3, V4 or customBundle)
router.post("/policy/apply", requireAuth, requireAdmin, async (req, res) => {
  try {
    const { version, customBundle } = req.body || {};
    const result = await applyLivePolicyUpdate({
      version,
      customBundle,
      appliedBy: req.user?.name || "Admin",
    });
    return res.status(result.success ? 200 : 400).json(result);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

router.post("/policy/reset", requireAuth, requireAdmin, async (req, res) => {
  try {
    const state = await resetPolicyToV1();
    return res.json({ message: "Policy reset to V1", activeVersion: state.activeVersion });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Extension 02: Scan text for prompt injection & list persisted audit logs
router.post("/security/scan", requireAuth, requireOfficerOrAdmin, async (req, res) => {
  try {
    const { text, source = "CITIZEN_COMPLAINT" } = req.body || {};
    return res.json(scanForAdversarialInputs(text, source));
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

router.get("/security/audit-logs", requireAuth, requireOfficerOrAdmin, async (req, res) => {
  try {
    const cases = await Grievance.find({
      "securityAuditLogs.0": { $exists: true },
    })
      .select("referenceNumber category status identityProtected securityAuditLogs createdAt")
      .sort({ updatedAt: -1 })
      .limit(50)
      .lean();
    return res.json(cases);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Extension 03: Linked tasks & hand-off loop detection
router.post("/grievances/:id/tasks", requireAuth, requireAdmin, async (req, res) => {
  try {
    const tasks = Array.isArray(req.body?.tasks) ? req.body.tasks : [req.body];
    const grievance = await addLinkedTasks(
      req.params.id,
      tasks,
      req.user?.name || "Admin"
    );
    return res.json(grievance);
  } catch (err) {
    return res.status(400).json({ message: err.message });
  }
});

router.patch(
  "/grievances/:id/tasks/:taskId/status",
  requireAuth,
  requireAdmin,
  async (req, res) => {
    try {
      const grievance = await updateLinkedTaskStatus(
        req.params.id,
        req.params.taskId,
        req.body?.status,
        req.user?.name || "Officer"
      );
      return res.json(grievance);
    } catch (err) {
      return res.status(400).json({ message: err.message });
    }
  }
);

router.post(
  "/grievances/:id/tasks/:taskId/transfer",
  requireAuth,
  requireAdmin,
  async (req, res) => {
    try {
      const result = await transferLinkedTask(req.params.id, req.params.taskId, {
        ...req.body,
        transferredBy: req.user?.name || "Officer",
      });
      return res.json(result);
    } catch (err) {
      return res.status(400).json({ message: err.message });
    }
  }
);

// Extension 04: Field verification & anti-spoofing
router.post("/grievances/:id/verify-field", requireAuth, requireAdmin, async (req, res) => {
  try {
    const result = await verifyFieldRepair(req.params.id, {
      ...req.body,
      submittedBy: req.user?.name || "Field Officer",
    });
    return res.json(result);
  } catch (err) {
    return res.status(400).json({ message: err.message });
  }
});

router.patch(
  "/grievances/:id/verify-field/:verificationId/review",
  requireAuth,
  requireAdmin,
  async (req, res) => {
    try {
      const result = await reviewFieldVerification(
        req.params.id,
        req.params.verificationId,
        {
          ...req.body,
          reviewedBy: req.user?.name || "Human Reviewer",
        }
      );
      return res.json(result);
    } catch (err) {
      return res.status(400).json({ message: err.message });
    }
  }
);

// Extension 05: Silent citizens list & manual reminder
router.get("/silent-citizens", requireAuth, requireAdmin, async (req, res) => {
  try {
    const cases = await Grievance.find({
      status: { $nin: ["RESOLVED", "CLOSED", "REJECTED"] },
      $or: [
        { "missingFields.0": { $exists: true } },
        { status: "DRAFT" },
        { "citizenEngagement.reminderCount": { $gt: 0 } },
        { "citizenEngagement.flaggedForHumanAttention": true },
      ],
    })
      .select(
        "referenceNumber category description location status priority missingFields citizenEngagement createdAt updatedAt"
      )
      .sort({ updatedAt: -1 })
      .lean();
    return res.json(cases);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

router.post("/silent-citizens/:id/remind", requireAuth, requireAdmin, async (req, res) => {
  try {
    const g = await Grievance.findById(req.params.id);
    if (!g) return res.status(404).json({ message: "Grievance not found" });

    const now = await getSimulatedNow();
    g.citizenEngagement.reminderCount = (g.citizenEngagement.reminderCount || 0) + 1;
    g.citizenEngagement.lastPromptedAt = now;
    g.citizenEngagement.reminders.push({
      sentAt: now,
      channel: g.customFields?.channel || "portal",
      message: `Reminder #${g.citizenEngagement.reminderCount}: Citizen reply still missing. Silence never counts as agreement that the problem is fixed.`,
    });

    if (
      req.body?.flagUrgent ||
      g.priority === "URGENT" ||
      g.priority === "HIGH" ||
      g.citizenEngagement.reminderCount >= 2
    ) {
      g.citizenEngagement.flaggedForHumanAttention = true;
      g.citizenEngagement.silenceReason =
        "Citizen did not reply; urgent case flagged for human attention. Case remains open.";
      g.needsHumanReview = true;
    }

    g.statusHistory.push({
      previousStatus: g.status,
      newStatus: g.status,
      changedBy: req.userId,
      changedByName: req.user?.name || "Admin",
      changedByRole: "ADMIN",
      note: `Sent reminder #${g.citizenEngagement.reminderCount} to silent citizen.${g.citizenEngagement.flaggedForHumanAttention ? " Flagged for human attention." : ""}`,
      timestamp: now,
    });

    await g.save();
    return res.json(g);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Extension 06: Recurring hotspots & preventive inspections
router.get("/hotspots", requireAuth, requireAdmin, async (req, res) => {
  try {
    const report = await analyzeRecurringHotspots();
    return res.json(report);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

router.patch("/hotspots/inspections/:id", requireAuth, requireAdmin, async (req, res) => {
  try {
    const { status, reviewNote = "" } = req.body || {};
    const inspection = await PreventiveInspection.findByIdAndUpdate(
      req.params.id,
      {
        status,
        reviewNote,
        reviewedBy: req.user?.name || "Officer",
        reviewedAt: new Date(),
      },
      { new: true }
    );
    if (!inspection) return res.status(404).json({ message: "Inspection not found" });
    return res.json(inspection);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Extension 07: Simulated clock & SLA evaluation
router.get("/clock", requireAuth, requireAdmin, async (req, res) => {
  try {
    const state = await getActivePolicyState();
    const simulatedNow = await getSimulatedNow();
    return res.json({
      simulatedNow,
      simulatedClockOffsetMs: state.simulatedClockOffsetMs || 0,
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

router.post("/clock/advance", requireAuth, requireAdmin, async (req, res) => {
  try {
    const { hours = 0, days = 0, evaluate = true } = req.body || {};
    const simulatedNow = await advanceSimulatedClock({ hours, days });
    const evaluation = evaluate ? await evaluateSlaAndSilentCitizens() : null;
    return res.json({ simulatedNow, evaluation });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

router.post("/clock/reset", requireAuth, requireAdmin, async (req, res) => {
  try {
    const simulatedNow = await resetSimulatedClock();
    return res.json({ simulatedNow });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

router.post("/sla/evaluate", requireAuth, requireAdmin, async (req, res) => {
  try {
    const evaluation = await evaluateSlaAndSilentCitizens();
    return res.json(evaluation);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Synthetic Nanded Demo Seeder (all 7 extensions)
router.post("/demo/seed", requireAuth, requireAdmin, async (req, res) => {
  try {
    const result = await seedSyntheticDemoScenarios(req.body?.citizenId || String(req.userId));
    return res.json(result);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

export default router;
