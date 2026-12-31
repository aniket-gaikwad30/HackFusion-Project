import Department from "../models/Department.js";
import User from "../models/User.js";
import Grievance from "../models/Grievance.js";
import { getActivePolicyState, resolveEffectiveRule } from "./policyEngine.js";

const PRIORITY_RANK = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  URGENT: 4,
};

const RANK_TO_PRIORITY = {
  1: "LOW",
  2: "MEDIUM",
  3: "HIGH",
  4: "URGENT",
};

/**
 * Determine grievance urgency/priority (LOW, MEDIUM, HIGH, URGENT)
 * combining AI assessment, policy baseline, and structured impact signals.
 */
export function determineUrgencyPriority({
  aiUrgency = null,
  aiUrgencyReason = "",
  defaultPriority = "MEDIUM",
  sensitive = false,
  customFields = {},
}) {
  const policyNorm =
    defaultPriority === "CRITICAL" ? "URGENT" : defaultPriority || "MEDIUM";
  const policyRank = PRIORITY_RANK[policyNorm] || 2;

  const aiNorm =
    aiUrgency && PRIORITY_RANK[String(aiUrgency).toUpperCase()]
      ? String(aiUrgency).toUpperCase()
      : null;

  // Start from AI assessment if available, otherwise policy baseline
  let rank = aiNorm ? PRIORITY_RANK[aiNorm] : policyRank;
  const reasons = [];

  if (aiNorm && aiUrgencyReason) {
    reasons.push(aiUrgencyReason.trim());
  } else if (aiNorm) {
    reasons.push(`AI assessed urgency as ${aiNorm}.`);
  } else {
    reasons.push(`Policy baseline priority is ${policyNorm}.`);
  }

  // Safety-critical / sensitive / CRITICAL policy categories cannot be downgraded below HIGH/URGENT
  if (policyNorm === "URGENT" && rank < 4) {
    rank = 4;
    reasons.push("Elevated to URGENT by critical policy category.");
  } else if (sensitive && rank < 3) {
    rank = 3;
    reasons.push("Elevated to HIGH because category is marked sensitive.");
  }

  // Structured field signals
  const accessBlocked =
    customFields?.access_blocked === true ||
    String(customFields?.access_blocked).toLowerCase() === "true";
  const impact = String(customFields?.impact || "").toLowerCase();
  const affectedSites = Number(customFields?.affected_sites || 0);
  const daysSeen = Number(customFields?.days_seen || 0);

  if (
    (accessBlocked || impact === "district" || affectedSites >= 10 || daysSeen >= 7) &&
    rank < 3
  ) {
    rank = 3;
    reasons.push("Elevated to HIGH due to blocked access, wide impact, or prolonged duration.");
  } else if ((impact === "area" || affectedSites >= 3) && rank < 2) {
    rank = 2;
    reasons.push("Elevated to MEDIUM due to multi-site or area-level impact.");
  }

  return {
    priority: RANK_TO_PRIORITY[rank] || "MEDIUM",
    urgencyReason: reasons.join(" "),
  };
}

/**
 * Resolve Department document and assign the least-loaded active OFFICER in that department.
 */
export async function assignDepartmentAndOfficer(departmentCode, departmentName) {
  if (!departmentCode && !departmentName) {
    return {
      assignedDepartment: null,
      assignedOfficer: null,
      assignedOfficerName: "",
    };
  }

  let dept = null;
  if (departmentCode) {
    dept = await Department.findOne({
      code: String(departmentCode).trim().toUpperCase(),
      isActive: true,
    });
  }
  if (!dept && departmentName) {
    dept = await Department.findOne({
      name: new RegExp(`^${String(departmentName).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
      isActive: true,
    });
  }

  // Auto-provision department record if defined in active policy but missing in MongoDB
  if (!dept && departmentCode && departmentName) {
    try {
      dept = await Department.findOneAndUpdate(
        { code: String(departmentCode).trim().toUpperCase() },
        {
          $setOnInsert: {
            name: departmentName.trim(),
            code: String(departmentCode).trim().toUpperCase(),
            isActive: true,
          },
        },
        { upsert: true, returnDocument: "after" }
      );
    } catch {
      dept = await Department.findOne({
        code: String(departmentCode).trim().toUpperCase(),
      });
    }
  }

  if (!dept) {
    return {
      assignedDepartment: null,
      assignedOfficer: null,
      assignedOfficerName: "",
    };
  }

  // Find active officers belonging to this department
  let officers = await User.find({
    role: "OFFICER",
    isActive: true,
    department: dept._id,
  })
    .select("_id name email")
    .lean();

  // If this department has no active officer yet, fall back to an active officer in another dept (preferring D020)
  if (!officers.length) {
    const coordDept = await Department.findOne({ code: "D020", isActive: true }).lean();
    if (coordDept) {
      officers = await User.find({
        role: "OFFICER",
        isActive: true,
        department: coordDept._id,
      })
        .select("_id name email")
        .lean();
    }
    if (!officers.length) {
      officers = await User.find({
        role: "OFFICER",
        isActive: true,
      })
        .select("_id name email")
        .lean();
    }
  }

  if (!officers.length) {
    return {
      assignedDepartment: dept._id,
      assignedOfficer: null,
      assignedOfficerName: "",
    };
  }

  // Pick the officer in this department with the fewest open grievances
  const officerIds = officers.map((o) => o._id);
  const counts = await Grievance.aggregate([
    {
      $match: {
        assignedOfficer: { $in: officerIds },
        status: { $nin: ["RESOLVED", "CLOSED", "REJECTED", "DRAFT"] },
      },
    },
    { $group: { _id: "$assignedOfficer", count: { $sum: 1 } } },
  ]);

  const countMap = new Map(counts.map((c) => [String(c._id), c.count]));
  let selected = officers[0];
  let minCount = countMap.get(String(selected._id)) ?? 0;

  for (const off of officers.slice(1)) {
    const c = countMap.get(String(off._id)) ?? 0;
    if (c < minCount) {
      minCount = c;
      selected = off;
    }
  }

  return {
    assignedDepartment: dept._id,
    assignedOfficer: selected._id,
    assignedOfficerName: selected.name,
  };
}

/**
 * Shared routing, department/officer assignment, SLA, priority, human-review,
 * and required-field computation used by all submission paths.
 */
export async function computeGrievanceRouting({
  categoryId = "",
  taluka = "",
  customFields = {},
  confidence = 1,
  aiUrgency = null,
  aiUrgencyReason = "",
}) {
  const policyState = await getActivePolicyState();

  const validCategoryIds = new Set(
    (policyState.categories || []).map((c) => c.category_id.toUpperCase())
  );
  const normalizedCatId =
    typeof categoryId === "string" &&
    validCategoryIds.has(categoryId.trim().toUpperCase())
      ? categoryId.trim().toUpperCase()
      : "";

  const effective = normalizedCatId
    ? resolveEffectiveRule(policyState, {
        categoryId: normalizedCatId,
        taluka,
      })
    : null;

  const isLowConfidence = typeof confidence === "number" && confidence < 0.7;
  const isUnknownCategory = !effective;

  const slaDays = effective?.sla_days || 5;
  const sensitive = Boolean(effective?.sensitive);
  const identityProtected = Boolean(
    effective?.identity_hiding || effective?.sensitive
  );
  const needsHumanReview = Boolean(
    isUnknownCategory ||
      isLowConfidence ||
      effective?.require_review ||
      sensitive
  );

  const { priority, urgencyReason } = determineUrgencyPriority({
    aiUrgency,
    aiUrgencyReason,
    defaultPriority: effective?.default_priority || "MEDIUM",
    sensitive,
    customFields,
  });

  const deptCode = effective?.department_id || "";
  const deptName = effective?.department_name || "Human Review Queue (Unassigned)";
  const assignment = await assignDepartmentAndOfficer(
    deptCode,
    effective ? deptName : ""
  );

  const missingFields = (effective?.required_fields || []).filter(
    (f) =>
      customFields[f.field_id] === undefined ||
      customFields[f.field_id] === null ||
      String(customFields[f.field_id]).trim() === ""
  );

  return {
    policyVersion: policyState.activeVersion,
    categoryId: effective?.category_id || "UNKNOWN",
    category: effective?.category || "OTHER",
    subcategory: effective?.subcategory || "Unclassified (Human Review)",
    assignedDepartmentCode: deptCode,
    assignedDepartmentName: deptName,
    assignedDepartment: assignment.assignedDepartment,
    assignedOfficer: assignment.assignedOfficer,
    assignedOfficerName: assignment.assignedOfficerName,
    slaDays,
    priority,
    urgencyReason,
    sensitive,
    identityProtected,
    needsHumanReview,
    missingFields,
    effectiveRule: effective,
  };
}
