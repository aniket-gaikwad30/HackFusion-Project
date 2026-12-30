import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import PolicyState from "../models/PolicyState.js";
import Grievance from "../models/Grievance.js";
import Department from "../models/Department.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const POLICIES_DIR = path.resolve(__dirname, "../data/policies");

const VERSION_FILES = {
  V1: {
    categories: "grievance_category_masterv1.txt",
    fields: "fieldsv1.txt",
    departments: "department_directoryV2.txt",
    localRules: "local_rules.txt",
  },
  V2: {
    categories: "grievance_category_masterv2.txt",
    fields: "fieldsv2.txt",
    departments: "department_directoryV2.txt",
    localRules: "local_rulesv2.txt",
  },
  V3: {
    categories: "grievance_category_masterv3.txt",
    fields: "fieldsv3.txt",
    departments: "department_directoryv3.txt",
    localRules: "local_rulesv3.txt",
  },
  V4: {
    categories: "grievance_category_masterv4.txt",
    fields: "fieldsv4.txt",
    departments: "department_directoryv4.txt",
    localRules: "local_rulesv4.txt",
  },
};

const VERSION_ORDER = ["V1", "V2", "V3", "V4"];

/**
 * Parse a single CSV line handling double-quoted fields.
 */
function parseCsvLine(line) {
  const result = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseCsvText(csvText) {
  const lines = String(csvText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];
  const headers = parseCsvLine(lines[0]);
  const rows = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = values[idx] !== undefined ? values[idx] : "";
    });
    rows.push(row);
  }
  return rows;
}

function normalizeBool(val) {
  if (typeof val === "boolean") return val;
  return String(val).toLowerCase() === "true";
}

function parseCategories(rows) {
  return rows.map((r) => ({
    category_id: r.category_id,
    category: r.category,
    subcategory: r.subcategory,
    responsible_department_id: r.responsible_department_id,
    responsible_department: r.responsible_department,
    default_assignee: r.default_assignee,
    sla_days: Number(r.sla_days),
    sensitive: normalizeBool(r.sensitive),
    identity_hiding: normalizeBool(r.identity_hiding),
    default_priority: r.default_priority || "MEDIUM",
    auto_resolution_allowed: normalizeBool(r.auto_resolution_allowed),
    policy_note: r.policy_note || "",
    required_fields: r.required_fields
      ? String(r.required_fields)
          .split("|")
          .map((s) => s.trim())
          .filter(Boolean)
      : [],
    evidence_mode: r.evidence_mode || "officer_note",
    escalation_hours: r.escalation_hours
      ? String(r.escalation_hours)
          .split("|")
          .map((n) => Number(n.trim()))
          .filter((n) => !Number.isNaN(n) && n > 0)
      : [24, 12],
  }));
}

function parseFields(rows) {
  return rows.map((r) => ({
    field_id: r.field_id,
    prompt: r.prompt,
    type: r.type || "text",
    constraint: r.constraint || "",
  }));
}

function parseLocalRules(rows) {
  return rows.map((r) => ({
    category_id: r.category_id,
    taluka: r.taluka,
    department_id: r.department_id,
    sla_days: Number(r.sla_days),
    require_review: normalizeBool(r.require_review),
  }));
}

function readBundleFromDisk(version) {
  const files = VERSION_FILES[version];
  if (!files) {
    throw new Error(`Unknown policy version: ${version}`);
  }
  const read = (f) => fs.readFileSync(path.join(POLICIES_DIR, f), "utf-8");

  const categoriesRaw = read(files.categories);
  const fieldsRaw = read(files.fields);
  const departmentsRaw = read(files.departments);
  const localRulesRaw = read(files.localRules);

  const checksum = crypto
    .createHash("sha256")
    .update(categoriesRaw + fieldsRaw + departmentsRaw + localRulesRaw)
    .digest("hex")
    .slice(0, 16);

  return {
    version,
    checksum,
    categories: parseCategories(parseCsvText(categoriesRaw)),
    fields: parseFields(parseCsvText(fieldsRaw)),
    departments: parseCsvText(departmentsRaw),
    localRules: parseLocalRules(parseCsvText(localRulesRaw)),
  };
}

/**
 * Validate a policy bundle before applying it live.
 * Returns { valid: boolean, errors: string[] }.
 */
export function validatePolicyBundle(bundle, currentActiveVersion = null) {
  const errors = [];

  if (!bundle || typeof bundle !== "object") {
    return { valid: false, errors: ["Policy payload must be an object."] };
  }

  if (!bundle.version || typeof bundle.version !== "string") {
    errors.push("Missing policy version identifier.");
  }

  // Enforce sequential order for built-in V2 -> V3 -> V4 updates
  if (
    currentActiveVersion &&
    VERSION_ORDER.includes(bundle.version) &&
    VERSION_ORDER.includes(currentActiveVersion)
  ) {
    const curIdx = VERSION_ORDER.indexOf(currentActiveVersion);
    const nextIdx = VERSION_ORDER.indexOf(bundle.version);
    if (nextIdx > curIdx + 1) {
      errors.push(
        `Updates must be applied in order from V2 through V4. Active version is ${currentActiveVersion}; please apply ${VERSION_ORDER[curIdx + 1]} before ${bundle.version}.`
      );
    }
  }

  if (!Array.isArray(bundle.categories) || bundle.categories.length === 0) {
    errors.push("Categories list is missing or empty.");
  }
  if (!Array.isArray(bundle.fields) || bundle.fields.length === 0) {
    errors.push("Fields schema list is missing or empty.");
  }
  if (!Array.isArray(bundle.departments) || bundle.departments.length === 0) {
    errors.push("Department directory is missing or empty.");
  }

  const fieldIds = new Set((bundle.fields || []).map((f) => f.field_id));
  const deptIds = new Set(
    (bundle.departments || []).map((d) => d.department_id)
  );

  for (const cat of bundle.categories || []) {
    if (!cat.category_id || !cat.category) {
      errors.push(`Category entry missing category_id or category name.`);
      continue;
    }
    if (!Number.isFinite(cat.sla_days) || cat.sla_days <= 0 || cat.sla_days > 365) {
      errors.push(
        `Invalid sla_days (${cat.sla_days}) for ${cat.category_id} (${cat.subcategory || cat.category}). Must be between 1 and 365.`
      );
    }
    if (!deptIds.has(cat.responsible_department_id)) {
      errors.push(
        `Unknown department_id "${cat.responsible_department_id}" referenced by ${cat.category_id}.`
      );
    }
    for (const rf of cat.required_fields || []) {
      if (!fieldIds.has(rf)) {
        errors.push(
          `Unknown required field "${rf}" referenced by ${cat.category_id}.`
        );
      }
    }
  }

  for (const rule of bundle.localRules || []) {
    if (!Number.isFinite(rule.sla_days) || rule.sla_days <= 0) {
      errors.push(
        `Invalid local rule sla_days (${rule.sla_days}) for ${rule.category_id} / ${rule.taluka}.`
      );
    }
    if (rule.department_id && !deptIds.has(rule.department_id)) {
      errors.push(
        `Unknown department_id "${rule.department_id}" in local rule for ${rule.category_id} / ${rule.taluka}.`
      );
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Ensure PolicyState exists in MongoDB (initialized to V1).
 */
export async function getActivePolicyState() {
  let state = await PolicyState.findOne({ key: "ACTIVE_POLICY" });
  if (!state) {
    const v1 = readBundleFromDisk("V1");
    state = await PolicyState.create({
      key: "ACTIVE_POLICY",
      activeVersion: "V1",
      categories: v1.categories,
      fields: v1.fields,
      departments: v1.departments,
      localRules: v1.localRules,
      appliedUpdates: [
        {
          version: "V1",
          checksum: v1.checksum,
          appliedBy: "SYSTEM_INIT",
          migratedCasesCount: 0,
          summary: "Initial V1 baseline policy loaded.",
        },
      ],
    });
  }
  return state;
}

/**
 * Resolve effective policy rule for a grievance given categoryId/category and taluka.
 */
export function resolveEffectiveRule(policyState, { categoryId, category, taluka, description }) {
  const categories = policyState?.categories || [];
  const localRules = policyState?.localRules || [];
  const fields = policyState?.fields || [];
  const departments = policyState?.departments || [];

  let matchedCat = null;
  if (categoryId) {
    matchedCat = categories.find(
      (c) => c.category_id.toUpperCase() === String(categoryId).toUpperCase()
    );
  }
  if (!matchedCat && description) {
    const descLower = description.toLowerCase();
    if (descLower.includes("pothole") || descLower.includes("road")) {
      matchedCat = categories.find((c) => c.category_id === "C001");
    } else if (descLower.includes("pipe") || descLower.includes("leak") || descLower.includes("water")) {
      matchedCat = categories.find((c) => c.category_id === "C003");
    } else if (descLower.includes("light") || descLower.includes("electric")) {
      matchedCat = categories.find((c) => c.category_id === "C009");
    } else if (descLower.includes("drain") || descLower.includes("sewer")) {
      matchedCat = categories.find((c) => c.category_id === "C008");
    } else if (descLower.includes("harass") || descLower.includes("safety")) {
      matchedCat = categories.find((c) => c.category_id === "C017");
    }
  }
  if (!matchedCat && category) {
    const catLower = String(category).toLowerCase();
    if (catLower === "electricity") {
      matchedCat = categories.find((c) => c.category_id === "C009");
    } else if (catLower === "harassment") {
      matchedCat = categories.find((c) => c.category_id === "C017");
    } else if (catLower === "scholarship") {
      matchedCat = categories.find((c) => c.category_id === "C019");
    } else {
      matchedCat = categories.find(
        (c) =>
          c.category.toLowerCase().includes(catLower) ||
          c.subcategory.toLowerCase().includes(catLower)
      );
    }
  }
  if (!matchedCat) {
    matchedCat = categories.find((c) => c.category_id === "C001") || categories[0];
  }

  if (!matchedCat) return null;

  // Check local rule override for (category_id, taluka)
  const talukaNorm = String(taluka || "Nanded").trim().toLowerCase();
  const local = localRules.find(
    (r) =>
      r.category_id === matchedCat.category_id &&
      String(r.taluka || "").trim().toLowerCase() === talukaNorm
  );

  // Note: for Demo Check Extension 01 (pothole in Nanded), C001 + Nanded uses master rule unless local rule overrides it.
  const effectiveDeptId = local?.department_id || matchedCat.responsible_department_id;
  const deptObj = departments.find((d) => d.department_id === effectiveDeptId);
  const effectiveDeptName =
    deptObj?.department_name || matchedCat.responsible_department;
  const effectiveSlaDays = local?.sla_days || matchedCat.sla_days;
  const requireReview =
    local?.require_review !== undefined
      ? local.require_review
      : matchedCat.sensitive || !matchedCat.auto_resolution_allowed;

  const requiredFieldDefs = (matchedCat.required_fields || [])
    .map((fid) => fields.find((f) => f.field_id === fid))
    .filter(Boolean);

  return {
    category_id: matchedCat.category_id,
    category: matchedCat.category,
    subcategory: matchedCat.subcategory,
    department_id: effectiveDeptId,
    department_name: effectiveDeptName,
    sla_days: effectiveSlaDays,
    sensitive: Boolean(matchedCat.sensitive),
    identity_hiding: Boolean(matchedCat.identity_hiding),
    default_priority: matchedCat.default_priority || "MEDIUM",
    auto_resolution_allowed: Boolean(matchedCat.auto_resolution_allowed),
    require_review: Boolean(requireReview),
    required_fields: requiredFieldDefs,
    evidence_mode: matchedCat.evidence_mode || "officer_note",
    escalation_hours: matchedCat.escalation_hours || [24, 12],
    policy_version: policyState.activeVersion,
    local_override_applied: Boolean(local),
  };
}

/**
 * Apply a policy & schema update live (either a version name "V2"|"V3"|"V4" or custom payload).
 */
export async function applyLivePolicyUpdate({
  version,
  customBundle = null,
  appliedBy = "ADMIN",
}) {
  const state = await getActivePolicyState();

  const bundle = customBundle
    ? {
        ...customBundle,
        checksum: crypto
          .createHash("sha256")
          .update(JSON.stringify(customBundle))
          .digest("hex")
          .slice(0, 16),
      }
    : readBundleFromDisk(version);

  // 1. Idempotency check: same version + checksum already applied
  const existing = state.appliedUpdates.find(
    (u) => u.version === bundle.version && u.checksum === bundle.checksum
  );
  if (existing) {
    return {
      success: true,
      alreadyApplied: true,
      activeVersion: state.activeVersion,
      message: `Update ${bundle.version} (${bundle.checksum}) was already applied at ${existing.appliedAt.toISOString()}. No duplicate work orders or migrations were created.`,
      migratedCasesCount: 0,
    };
  }

  // 2. Validate bundle
  const validation = validatePolicyBundle(bundle, state.activeVersion);
  if (!validation.valid) {
    state.rejectedUpdates.push({
      version: bundle.version || "UNKNOWN",
      validationErrors: validation.errors,
      rejectedAt: new Date(),
    });
    await state.save();

    return {
      success: false,
      alreadyApplied: false,
      activeVersion: state.activeVersion,
      errors: validation.errors,
      message: `Policy update rejected. Previous rules (${state.activeVersion}) remain active.`,
    };
  }

  // 3. Apply new rules to PolicyState
  state.activeVersion = bundle.version;
  state.categories = bundle.categories;
  state.fields = bundle.fields;
  state.departments = bundle.departments;
  state.localRules = bundle.localRules || [];

  // Sync Department collection in MongoDB (non-blocking upsert for new departments like D021..D028)
  for (const d of bundle.departments) {
    try {
      await Department.findOneAndUpdate(
        { code: d.department_id },
        {
          $setOnInsert: {
            name: d.department_name,
            code: d.department_id,
            description: d.service_scope || "",
            isActive: true,
          },
        },
        { upsert: true, new: true }
      );
    } catch {
      // Ignore name conflicts if department already exists under another code
    }
  }

  // 4. Migrate open cases without restarting or losing case ID / history
  const openGrievances = await Grievance.find({
    status: { $nin: ["RESOLVED", "CLOSED", "REJECTED"] },
  });

  let migratedCount = 0;
  const migrationKey = `${bundle.version}:${bundle.checksum}`;

  for (const g of openGrievances) {
    if ((g.appliedPolicyMigrations || []).includes(migrationKey)) {
      continue; // Already migrated for this exact update
    }

    const effective = resolveEffectiveRule(state, {
      categoryId: g.categoryId,
      category: g.category,
      taluka: g.taluka,
      description: g.description || g.complaint,
    });

    if (!effective) continue;

    const prevDept = g.assignedDepartmentName || "Unassigned";
    const prevSla = g.slaDays;
    const baseDate = g.originalSubmittedAt || g.createdAt || new Date();
    const newDueAt = new Date(
      new Date(baseDate).getTime() + effective.sla_days * 24 * 60 * 60 * 1000
    );

    const existingCustom = g.customFields || {};
    const missingFields = effective.required_fields.filter(
      (f) =>
        existingCustom[f.field_id] === undefined ||
        existingCustom[f.field_id] === null ||
        String(existingCustom[f.field_id]).trim() === ""
    );

    g.categoryId = effective.category_id;
    g.subcategory = effective.subcategory;
    g.policyVersion = bundle.version;
    g.assignedDepartmentCode = effective.department_id;
    g.assignedDepartmentName = effective.department_name;
    g.slaDays = effective.sla_days;
    g.dueAt = newDueAt;
    if (!g.originalSubmittedAt) {
      g.originalSubmittedAt = baseDate;
    }
    g.missingFields = missingFields;
    g.identityProtected = g.identityProtected || effective.identity_hiding;
    g.appliedPolicyMigrations.push(migrationKey);

    const missingLabels = missingFields.map((f) => f.prompt).join(", ");
    g.statusHistory.push({
      previousStatus: g.status,
      newStatus: g.status,
      changedBy: null,
      changedByName: `Policy Engine (${bundle.version})`,
      changedByRole: "SYSTEM",
      note: `Live policy ${bundle.version} applied: Department ${prevDept} -> ${effective.department_name}; SLA ${prevSla}d -> ${effective.sla_days}d from original submission (${newDueAt.toISOString().slice(0, 10)}).${missingLabels ? ` Asking citizen only for missing details: ${missingLabels}` : ""}`,
      timestamp: new Date(),
    });

    await g.save();
    migratedCount++;
  }

  state.appliedUpdates.push({
    version: bundle.version,
    checksum: bundle.checksum,
    appliedBy,
    migratedCasesCount: migratedCount,
    summary: `Applied ${bundle.version} live; migrated ${migratedCount} open case(s).`,
  });
  await state.save();

  return {
    success: true,
    alreadyApplied: false,
    activeVersion: state.activeVersion,
    migratedCasesCount: migratedCount,
    message: `Policy ${bundle.version} applied live. ${migratedCount} open case(s) updated in place.`,
  };
}

/**
 * Reset policy state back to V1 (useful for re-running live demos).
 */
export async function resetPolicyToV1() {
  const v1 = readBundleFromDisk("V1");
  const state = await PolicyState.findOneAndUpdate(
    { key: "ACTIVE_POLICY" },
    {
      $set: {
        activeVersion: "V1",
        categories: v1.categories,
        fields: v1.fields,
        departments: v1.departments,
        localRules: v1.localRules,
        appliedUpdates: [
          {
            version: "V1",
            checksum: v1.checksum,
            appliedBy: "SYSTEM_RESET",
            migratedCasesCount: 0,
            summary: "Reset to V1 baseline policy.",
          },
        ],
        rejectedUpdates: [],
        simulatedClockOffsetMs: 0,
      },
    },
    { upsert: true, new: true }
  );
  return state;
}
