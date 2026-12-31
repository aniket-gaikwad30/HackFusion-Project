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
} from "../services/policyEngine.js";
import { computeGrievanceRouting } from "../services/grievanceRoutingService.js";
import {
  scanForAdversarialInputs,
  buildPublicSafeTrace,
} from "../services/securityGuard.js";
import {
  addLinkedTasks,
  updateLinkedTaskStatus,
  transferLinkedTask,
  planMultiDepartmentTasks,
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
  recordHumanInterventionDecision,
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
      categoryId,
      description,
      location = "",
      taluka = "",
      urgency = null,
      urgencyReason = "",
      customFields = {},
      isDraft = false,
      draftId = null,
    } = req.body || {};

    if (!description && !complaint) {
      return res.status(400).json({ message: "Complaint description is required" });
    }

    const trimmedLocation = typeof location === "string" ? location.trim() : "";
    if (!isDraft && !trimmedLocation) {
      return res.status(400).json({ message: "Location is required" });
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

    // 3. Shared routing service (identical to /api/grievances/analyze + /confirm)
    const routing = await computeGrievanceRouting({
      categoryId,
      taluka,
      customFields,
      confidence: 1,
      aiUrgency: urgency,
      aiUrgencyReason: urgencyReason,
    });

    const now = await getSimulatedNow();
    const dueAt = new Date(now.getTime() + routing.slaDays * 24 * 60 * 60 * 1000);

    const citizen = await User.findById(req.userId).select("name role").lean();
    const nextStatus = isDraft
      ? "DRAFT"
      : routing.needsHumanReview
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
        const finalLoc = trimmedLocation || existingDraft.location || "";
        if (!isDraft && !finalLoc) {
          return res.status(400).json({ message: "Location is required" });
        }
        existingDraft.complaint = complaint || existingDraft.complaint;
        existingDraft.description = description || existingDraft.description;
        existingDraft.location = finalLoc;
        existingDraft.locationKey = finalLoc.trim().toLowerCase();
        existingDraft.taluka = taluka;
        existingDraft.category = routing.category;
        existingDraft.categoryId = routing.categoryId;
        existingDraft.subcategory = routing.subcategory;
        existingDraft.assignedDepartmentCode = routing.assignedDepartmentCode;
        existingDraft.assignedDepartmentName = routing.assignedDepartmentName;
        existingDraft.assignedDepartment = routing.assignedDepartment;
        existingDraft.assignedOfficer = routing.assignedOfficer;
        existingDraft.policyVersion = routing.policyVersion;
        existingDraft.slaDays = routing.slaDays;
        existingDraft.priority = routing.priority;
        existingDraft.aiMetadata = {
          ...(existingDraft.aiMetadata || {}),
          urgencyReason: routing.urgencyReason || null,
        };
        existingDraft.sensitive = routing.sensitive;
        existingDraft.identityProtected = routing.identityProtected;
        existingDraft.needsHumanReview = routing.needsHumanReview;
        existingDraft.customFields = { ...(existingDraft.customFields || {}), ...customFields };
        existingDraft.missingFields = routing.missingFields;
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

    const autoTasks = await planMultiDepartmentTasks(
      `${description || ""} ${complaint || ""}`,
      now
    );

    const created = await Grievance.create({
      referenceNumber: "GRV-" + crypto.randomUUID().slice(0, 8).toUpperCase(),
      citizenId: req.userId,
      clientRequestId: clientRequestId ? String(clientRequestId) : null,
      complaint: complaint || description,
      description: description || complaint,
      category: routing.category,
      categoryId: routing.categoryId,
      subcategory: routing.subcategory,
      location: trimmedLocation,
      locationKey: trimmedLocation.toLowerCase(),
      taluka,
      policyVersion: routing.policyVersion,
      assignedDepartmentCode: routing.assignedDepartmentCode,
      assignedDepartmentName: routing.assignedDepartmentName,
      assignedDepartment: routing.assignedDepartment,
      assignedOfficer: routing.assignedOfficer,
      slaDays: routing.slaDays,
      originalSubmittedAt: isDraft ? null : now,
      dueAt: isDraft ? null : dueAt,
      sensitive: routing.sensitive,
      identityProtected: routing.identityProtected,
      needsHumanReview: routing.needsHumanReview,
      priority: routing.priority,
      aiMetadata: {
        confidence: 1,
        language: "English",
        urgencyReason: routing.urgencyReason || null,
      },
      customFields,
      missingFields: routing.missingFields,
      tasks: autoTasks,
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
            : `Submitted under ${routing.policyVersion} (${routing.assignedDepartmentName}${routing.assignedOfficerName ? ` — Assigned to ${routing.assignedOfficerName}` : ""}, ${routing.slaDays}d SLA).${scan.hasAdversarialInput ? " Adversarial instructions were ignored & logged." : ""}`,
          timestamp: now,
        },
      ],
      officerHistory:
        !isDraft && routing.assignedOfficer
          ? [
              {
                level: 1,
                ownerRole: "DUTY_OFFICER",
                officerId: routing.assignedOfficer,
                officerName: routing.assignedOfficerName || "Duty Officer",
                reason: "Initial complaint assignment",
                assignedAt: now,
              },
            ]
          : [],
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
      req.body?.reason,
      req.body?.supportingEvidence
    );
    return res.json(grievance);
  } catch (err) {
    return res.status(400).json({ message: err.message });
  }
});

// Extension 02: Public-safe trace with identity protection + strict ownership/staff RBAC
router.get("/grievances/:id/public-trace", requireAuth, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid grievance ID" });
    }
    const grievance = await Grievance.findById(req.params.id);
    if (!grievance) return res.status(404).json({ message: "Grievance not found" });

    const requester = await User.findById(req.userId).select("role isActive").lean();
    const isStaff =
      requester &&
      requester.isActive !== false &&
      ["ADMIN", "OFFICER"].includes(requester.role);
    const isOwner = String(grievance.citizenId) === String(req.userId);

    if (!isOwner && !isStaff) {
      return res.status(403).json({
        message: "Access denied: you are not authorized to view this grievance.",
      });
    }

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

// Extension 06: Recurring hotspots & preventive inspections (rule-based)
router.get("/hotspots", requireAuth, requireOfficerOrAdmin, async (req, res) => {
  try {
    const { timeWindowDays, locationToleranceMeters, minIncidents } = req.query || {};
    const report = await analyzeRecurringHotspots({
      timeWindowDays,
      locationToleranceMeters,
      minIncidents,
    });
    return res.json(report);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

router.patch("/hotspots/inspections/:id", requireAuth, requireOfficerOrAdmin, async (req, res) => {
  try {
    const { status, reviewNote = "", scheduledFor = null } = req.body || {};
    const allowed = ["PROPOSED", "APPROVED", "SCHEDULED", "REJECTED", "DISMISSED", "COMPLETED"];
    if (!allowed.includes(status)) {
      return res.status(400).json({ message: `Invalid inspection status: ${status}` });
    }
    const update = {
      status,
      reviewNote,
      reviewedBy: req.user?.name || "Officer",
      reviewedAt: new Date(),
    };
    if (scheduledFor) {
      update.scheduledFor = new Date(scheduledFor);
    }
    if (status === "COMPLETED") {
      update.completedAt = new Date();
    }
    const inspection = await PreventiveInspection.findByIdAndUpdate(
      req.params.id,
      update,
      { returnDocument: "after" }
    );
    if (!inspection) return res.status(404).json({ message: "Inspection not found" });
    return res.json(inspection);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Extension 06 Working Demo (executes actual rule-based logic on SAMPLE DATA)
router.post("/hotspots/demo/run", requireAuth, requireOfficerOrAdmin, async (req, res) => {
  try {
    const { demo = "demo2" } = req.body || {};
    const citizenId = String(req.userId);
    const year = new Date().getFullYear();

    if (demo === "demo1") {
      // Demo 1: 3 reports of SAME leakage, same locality, close dates -> 1 incident, NO hotspot
      const baseTime = new Date(year, 10, 10, 9, 0, 0).getTime(); // Nov 10
      const samples = [
        {
          referenceNumber: "SAMPLE-HOT-D1-1",
          description: "SAMPLE DATA: Water leakage near Shivaji Nagar Main Chowk reported by Resident A.",
          originalSubmittedAt: new Date(baseTime),
        },
        {
          referenceNumber: "SAMPLE-HOT-D1-2",
          description: "SAMPLE DATA: Same water pipe leakage near Shivaji Nagar Main Chowk reported by Resident B.",
          originalSubmittedAt: new Date(baseTime + 10 * 3600 * 1000),
        },
        {
          referenceNumber: "SAMPLE-HOT-D1-3",
          description: "SAMPLE DATA: Ongoing water leakage near Shivaji Nagar Main Chowk reported by Resident C.",
          originalSubmittedAt: new Date(baseTime + 26 * 3600 * 1000),
        },
      ];
      for (const s of samples) {
        await Grievance.findOneAndUpdate(
          { referenceNumber: s.referenceNumber },
          {
            $set: {
              citizenId,
              category: "Water Supply",
              categoryId: "C003",
              subcategory: "Pipeline leakage",
              location: "Shivaji Nagar Main Chowk, Nanded",
              locationKey: "shivaji nagar main chowk, nanded",
              taluka: "Nanded",
              coordinates: { lat: 19.1383, lng: 77.321 },
              assignedDepartmentName: "Water Supply Department",
              status: "IN_PROGRESS",
              description: s.description,
              originalSubmittedAt: s.originalSubmittedAt,
              createdAt: s.originalSubmittedAt,
            },
          },
          { upsert: true, returnDocument: "after" }
        );
      }
    } else {
      // Demo 2: 3 separate leakages in Sept, Oct, Dec with earlier repairs -> 3 incidents, 1 hotspot
      const samples = [
        {
          referenceNumber: "SAMPLE-HOT-D2-SEP",
          description: "SAMPLE DATA: Underground water pipeline leakage at Taroda Naka Sector 1 (September).",
          originalSubmittedAt: new Date(year, 8, 12, 10, 0, 0), // Sept 12
          repairedAt: new Date(year, 8, 15, 16, 0, 0),
          status: "RESOLVED",
        },
        {
          referenceNumber: "SAMPLE-HOT-D2-OCT",
          description: "SAMPLE DATA: Second pipeline leakage at Taroda Naka Sector 1 after earlier patch (October).",
          originalSubmittedAt: new Date(year, 9, 18, 11, 0, 0), // Oct 18
          repairedAt: new Date(year, 9, 21, 15, 0, 0),
          status: "RESOLVED",
        },
        {
          referenceNumber: "SAMPLE-HOT-D2-DEC",
          description: "SAMPLE DATA: Third recurring water pipeline leakage at Taroda Naka Sector 1 (December).",
          originalSubmittedAt: new Date(year, 11, 8, 9, 30, 0), // Dec 8
          repairedAt: null,
          status: "SUBMITTED",
        },
      ];
      for (const s of samples) {
        await Grievance.findOneAndUpdate(
          { referenceNumber: s.referenceNumber },
          {
            $set: {
              citizenId,
              category: "Water Supply",
              categoryId: "C003",
              subcategory: "Pipeline leakage",
              location: "Taroda Naka Sector 1, Nanded",
              locationKey: "taroda naka sector 1, nanded",
              taluka: "Nanded",
              coordinates: { lat: 19.1612, lng: 77.3058 },
              assignedDepartmentName: "Water Supply Department",
              status: s.status,
              repairedAt: s.repairedAt,
              description: s.description,
              originalSubmittedAt: s.originalSubmittedAt,
              createdAt: s.originalSubmittedAt,
            },
          },
          { upsert: true, returnDocument: "after" }
        );
      }
    }

    const report = await analyzeRecurringHotspots(req.query || {});
    return res.json({ demo, report });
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
    const evaluation = await evaluateSlaAndSilentCitizens({ isDemo: { $ne: true } });
    return res.json(evaluation);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Extension 07: Admin manual decision for Human Intervention cases
router.post("/escalations/:id/human-decision", requireAuth, requireAdmin, async (req, res) => {
  try {
    const updated = await recordHumanInterventionDecision(req.params.id, {
      decision: req.body?.decision || "KEEP_OPEN",
      note: req.body?.note,
      adminUser: req.user,
      nextDeadlineHours: req.body?.nextDeadlineHours || 24,
    });
    return res.json(updated);
  } catch (err) {
    return res.status(400).json({ message: err.message });
  }
});

// Extension 07 Isolated Demo Mode (separate from real grievances via isDemo: true)
router.get("/escalations/demo", requireAuth, requireAdmin, async (req, res) => {
  try {
    const demoCase = await Grievance.findOne({
      referenceNumber: "DEMO-ESC-CLOCK",
      isDemo: true,
    })
      .populate("assignedOfficer", "name email")
      .lean();
    const simulatedNow = await getSimulatedNow();
    return res.json({ demoCase, simulatedNow });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

router.post("/escalations/demo/start", requireAuth, requireAdmin, async (req, res) => {
  try {
    await resetSimulatedClock();
    const now = await getSimulatedNow();
    const dayMs = 24 * 60 * 60 * 1000;
    const submittedAt = new Date(now.getTime() - 3 * dayMs);
    const initialDue = new Date(now.getTime() + 2 * dayMs);

    await Grievance.deleteOne({ referenceNumber: "DEMO-ESC-CLOCK" });
    const demoCase = await Grievance.create({
      referenceNumber: "DEMO-ESC-CLOCK",
      citizenId: String(req.userId),
      isDemo: true,
      category: "Roads and Infrastructure",
      categoryId: "C001",
      subcategory: "Potholes / damaged roads",
      description: "[DEMO] Deep pothole repair at Degloor Naka, Nanded initially marked resolved by Duty Officer.",
      complaint: "[DEMO] Deep pothole repair at Degloor Naka, Nanded",
      location: "Degloor Naka, Nanded",
      locationKey: "degloor naka, nanded",
      taluka: "Nanded",
      assignedDepartmentCode: "D001",
      assignedDepartmentName: "Public Works Department",
      slaDays: 5,
      originalSubmittedAt: submittedAt,
      dueAt: initialDue,
      status: "RESOLVED",
      priority: "HIGH",
      repairedAt: new Date(now.getTime() - 4 * 3600 * 1000),
      resolution: {
        summary: "[DEMO] Duty Officer applied temporary cold-mix patch and marked resolved.",
        resolvedAt: new Date(now.getTime() - 4 * 3600 * 1000),
      },
      escalation: {
        isEscalated: false,
        level: 1,
        ownerRole: "DUTY_OFFICER",
        needsHumanIntervention: false,
        processedTriggers: [],
      },
      officerHistory: [
        {
          level: 1,
          ownerRole: "DUTY_OFFICER",
          officerName: "Public Works Department - Duty Officer (Demo)",
          reason: "Initial submission assignment",
          assignedAt: submittedAt,
        },
      ],
      statusHistory: [
        {
          previousStatus: "DRAFT",
          newStatus: "SUBMITTED",
          changedByName: "Demo Citizen",
          changedByRole: "CITIZEN",
          note: "Original complaint submitted.",
          timestamp: submittedAt,
        },
        {
          previousStatus: "IN_PROGRESS",
          newStatus: "RESOLVED",
          changedByName: "Duty Officer (Level 1)",
          changedByRole: "OFFICER",
          note: "Duty Officer marked grievance resolved.",
          timestamp: new Date(now.getTime() - 4 * 3600 * 1000),
        },
      ],
    });

    return res.json({ demoCase, simulatedNow: now });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

router.post("/escalations/demo/dispute", requireAuth, requireAdmin, async (req, res) => {
  try {
    const existing = await Grievance.findOne({
      referenceNumber: "DEMO-ESC-CLOCK",
      isDemo: true,
    });
    if (!existing) {
      return res.status(404).json({ message: "Start the demo first." });
    }
    const updated = await disputeGrievanceResolution(
      existing._id,
      existing.citizenId,
      req.body?.reason || "Patch washed away after rain; pothole still hazardous.",
      ["citizen-dispute-photo-evidence.jpg"]
    );
    const simulatedNow = await getSimulatedNow();
    return res.json({ demoCase: updated, simulatedNow });
  } catch (err) {
    return res.status(400).json({ message: err.message });
  }
});

router.post("/escalations/demo/advance", requireAuth, requireAdmin, async (req, res) => {
  try {
    const { hours = 26, days = 0 } = req.body || {};
    const simulatedNow = await advanceSimulatedClock({ hours, days });
    const evaluation = await evaluateSlaAndSilentCitizens({
      referenceNumber: "DEMO-ESC-CLOCK",
      isDemo: true,
    });
    const demoCase = await Grievance.findOne({
      referenceNumber: "DEMO-ESC-CLOCK",
      isDemo: true,
    }).lean();
    return res.json({ simulatedNow, evaluation, demoCase });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

router.post("/escalations/demo/reset", requireAuth, requireAdmin, async (req, res) => {
  try {
    await Grievance.deleteOne({ referenceNumber: "DEMO-ESC-CLOCK", isDemo: true });
    const simulatedNow = await resetSimulatedClock();
    return res.json({ demoCase: null, simulatedNow });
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
