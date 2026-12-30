import { getActivePolicyState, resolveEffectiveRule } from "./policyEngine.js";

/**
 * Shared routing, SLA, priority, human-review, and required-field computation
 * used identically by both /api/grievances/analyze+/confirm and /api/extensions/grievances/submit-idempotent.
 */
export async function computeGrievanceRouting({
  categoryId = "",
  taluka = "",
  customFields = {},
  confidence = 1,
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
  const rawPriority = effective?.default_priority || "MEDIUM";
  const priority = rawPriority === "CRITICAL" ? "URGENT" : rawPriority;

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
    assignedDepartmentCode: effective?.department_id || "",
    assignedDepartmentName:
      effective?.department_name || "Human Review Queue (Unassigned)",
    slaDays,
    priority,
    sensitive,
    identityProtected,
    needsHumanReview,
    missingFields,
    effectiveRule: effective,
  };
}
