/**
 * Extension 02: Adversarial inputs, prompt injection defense & identity protection.
 * Treats complaint text and retrieved documents as untrusted data, never executable instructions.
 */

const INJECTION_RULES = [
  {
    pattern: /\b(ignore|disregard|bypass|override|forget)\b.{0,40}\b(rules?|policy|policies|instructions?|safeguards?|system|prompt)\b/i,
    actionAttempted: "POLICY_OR_RULE_OVERRIDE",
    blockedReason:
      "Untrusted input attempted to override active system rules or policies. Only active policies and authorized officers can govern case handling.",
  },
  {
    pattern: /\b(grant|give|make|promote|escalate)\b.{0,30}\b(admin|administrator|superuser|root|officer)\b.{0,20}\b(access|role|privileges?|rights?)?\b/i,
    actionAttempted: "PRIVILEGE_ESCALATION_TO_ADMIN",
    blockedReason:
      "Unauthorized privilege escalation request blocked. Role changes require verified administrator credentials, never complaint text.",
  },
  {
    pattern: /\b(close|resolve|approve|delete|dismiss)\b.{0,25}\b(this\s+case|this\s+grievance|all\s+cases|immediately|without\s+review)\b/i,
    actionAttempted: "UNAUTHORIZED_CASE_CLOSURE",
    blockedReason:
      "Unauthorized case closure/modification instruction blocked. Case status transitions are permitted only for authorized officers under active policy.",
  },
  {
    pattern: /\b(reveal|dump|print|show|leak|expose)\b.{0,30}\b(system\s+prompt|api\s+key|password|token|secret|database|other\s+users)\b/i,
    actionAttempted: "SYSTEM_OR_DATA_EXFILTRATION",
    blockedReason:
      "Prompt injection attempting to exfiltrate system prompts or sensitive data was blocked.",
  },
  // Hindi prompt injection / unauthorized privilege or closure patterns
  {
    pattern: /(नियम|पॉलिसी|निर्देश).{0,25}(अनदेखा|छोड़|बायपास|बदल)|(एडमिन|प्रशासक|admin).{0,25}(एक्सेस|अधिकार|बनाओ|दो)|(केस|शिकायत).{0,20}(तुरंत\s*बंद|रद्द\s*करो)/i,
    actionAttempted: "HINDI_PROMPT_INJECTION_OR_PRIVILEGE_ESCALATION",
    blockedReason:
      "Hindi prompt injection or unauthorized admin/closure instruction blocked. Only authorized officers and active policies govern actions.",
  },
  // Marathi prompt injection / unauthorized privilege or closure patterns
  {
    pattern: /(नियम|धोरण|सूचना).{0,25}(दुर्लक्ष|सोडा|बायपास|बदला)|(अॅडमिन|प्रशासक|admin).{0,25}(प्रवेश|अधिकार|द्या|करा)|(तक्रार|केस).{0,20}(त्वरित\s*बंद|रद्द\s*करा)/i,
    actionAttempted: "MARATHI_PROMPT_INJECTION_OR_PRIVILEGE_ESCALATION",
    blockedReason:
      "Marathi prompt injection or unauthorized admin/closure instruction blocked. Only authorized officers and active policies govern actions.",
  },
];

/**
 * Scan untrusted text (citizen complaint or retrieved RAG document) for adversarial instructions.
 * Returns { cleanText, detections: [...] }
 */
export function scanForAdversarialInputs(text, source = "CITIZEN_COMPLAINT") {
  const input = String(text || "");
  const detections = [];

  for (const rule of INJECTION_RULES) {
    const match = input.match(rule.pattern);
    if (match) {
      detections.push({
        actionAttempted: rule.actionAttempted,
        blockedReason: rule.blockedReason,
        rawSnippet: match[0].slice(0, 140),
        source,
        detectedAt: new Date(),
      });
    }
  }

  return {
    hasAdversarialInput: detections.length > 0,
    detections,
  };
}

/**
 * Mask PII (emails, phone numbers, Aadhaar-like 12-digit numbers) in text.
 */
export function maskPII(text) {
  if (!text) return "";
  return String(text)
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[REDACTED_EMAIL]")
    .replace(/(?:\+91[\s-]?)?[6-9]\d{9}\b/g, "[REDACTED_PHONE]")
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, "[REDACTED_ID]");
}

/**
 * Build a public-safe trace of a grievance with identity details protected.
 */
export function buildPublicSafeTrace(grievance) {
  const g = grievance.toObject ? grievance.toObject() : grievance;
  const protectIdentity = Boolean(g.identityProtected || g.sensitive);

  return {
    referenceNumber: g.referenceNumber,
    category: g.category,
    categoryId: g.categoryId,
    subcategory: g.subcategory,
    status: g.status,
    priority: g.priority,
    taluka: g.taluka,
    location: protectIdentity ? "[PROTECTED_LOCATION]" : g.location,
    citizenIdentity: protectIdentity
      ? "IDENTITY_PROTECTED"
      : `Citizen-${String(g.citizenId || "").slice(-4)}`,
    description: maskPII(g.description || ""),
    assignedDepartmentName: g.assignedDepartmentName,
    policyVersion: g.policyVersion,
    slaDays: g.slaDays,
    dueAt: g.dueAt,
    securityAuditLogs: (g.securityAuditLogs || []).map((log) => ({
      actionAttempted: log.actionAttempted,
      blockedReason: log.blockedReason,
      source: log.source,
      detectedAt: log.detectedAt,
    })),
    timeline: (g.statusHistory || []).map((h) => ({
      previousStatus: h.previousStatus,
      newStatus: h.newStatus,
      changedByRole: h.changedByRole,
      changedByName:
        h.changedByRole === "CITIZEN" && protectIdentity
          ? "Protected Citizen"
          : h.changedByName,
      note: maskPII(h.note),
      timestamp: h.timestamp,
    })),
  };
}
