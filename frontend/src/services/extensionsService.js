import API from "../api/axios";

const getHeaders = () => {
  const token =
    localStorage.getItem("token") || localStorage.getItem("authToken");
  return token ? { Authorization: `Bearer ${token}` } : {};
};

export const extensionsService = {
  // Citizen & shared
  getActivePolicy: async () =>
    (await API.get("/extensions/policy/active", { headers: getHeaders() })).data,

  getMyGrievances: async () =>
    (await API.get("/grievances/mine", { headers: getHeaders() })).data,

  getMyDrafts: async () =>
    (await API.get("/extensions/grievances/drafts", { headers: getHeaders() })).data,

  submitIdempotent: async (payload) =>
    (
      await API.post("/extensions/grievances/submit-idempotent", payload, {
        headers: getHeaders(),
      })
    ).data,

  submitMissingFields: async (id, answers) =>
    (
      await API.patch(
        `/extensions/grievances/${id}/missing-fields`,
        { answers },
        { headers: getHeaders() }
      )
    ).data,

  disputeGrievance: async (id, reason, supportingEvidence = []) =>
    (
      await API.post(
        `/extensions/grievances/${id}/dispute`,
        { reason, supportingEvidence },
        { headers: getHeaders() }
      )
    ).data,

  recordHumanDecision: async (id, payload) =>
    (
      await API.post(
        `/extensions/escalations/${id}/human-decision`,
        payload,
        { headers: getHeaders() }
      )
    ).data,

  getEscalationDemo: async () =>
    (await API.get("/extensions/escalations/demo", { headers: getHeaders() })).data,

  startEscalationDemo: async () =>
    (
      await API.post(
        "/extensions/escalations/demo/start",
        {},
        { headers: getHeaders() }
      )
    ).data,

  disputeEscalationDemo: async (reason) =>
    (
      await API.post(
        "/extensions/escalations/demo/dispute",
        { reason },
        { headers: getHeaders() }
      )
    ).data,

  advanceEscalationDemo: async (payload) =>
    (
      await API.post(
        "/extensions/escalations/demo/advance",
        payload,
        { headers: getHeaders() }
      )
    ).data,

  resetEscalationDemo: async () =>
    (
      await API.post(
        "/extensions/escalations/demo/reset",
        {},
        { headers: getHeaders() }
      )
    ).data,

  getPublicTrace: async (id) =>
    (
      await API.get(`/extensions/grievances/${id}/public-trace`, {
        headers: getHeaders(),
      })
    ).data,

  // Admin / Officer
  applyPolicyUpdate: async (payload) =>
    (
      await API.post("/extensions/policy/apply", payload, {
        headers: getHeaders(),
      })
    ).data,

  resetPolicyToV1: async () =>
    (await API.post("/extensions/policy/reset", {}, { headers: getHeaders() })).data,

  scanAdversarial: async (text, source = "CITIZEN_COMPLAINT") =>
    (
      await API.post(
        "/extensions/security/scan",
        { text, source },
        { headers: getHeaders() }
      )
    ).data,

  getSecurityAuditLogs: async () =>
    (
      await API.get("/extensions/security/audit-logs", {
        headers: getHeaders(),
      })
    ).data,

  seedDemoScenarios: async () =>
    (await API.post("/extensions/demo/seed", {}, { headers: getHeaders() })).data,

  addLinkedTasks: async (grievanceId, tasks) =>
    (
      await API.post(
        `/extensions/grievances/${grievanceId}/tasks`,
        { tasks },
        { headers: getHeaders() }
      )
    ).data,

  updateTaskStatus: async (grievanceId, taskId, status) =>
    (
      await API.patch(
        `/extensions/grievances/${grievanceId}/tasks/${taskId}/status`,
        { status },
        { headers: getHeaders() }
      )
    ).data,

  transferTask: async (grievanceId, taskId, payload) =>
    (
      await API.post(
        `/extensions/grievances/${grievanceId}/tasks/${taskId}/transfer`,
        payload,
        { headers: getHeaders() }
      )
    ).data,

  verifyFieldRepair: async (grievanceId, payload) =>
    (
      await API.post(
        `/extensions/grievances/${grievanceId}/verify-field`,
        payload,
        { headers: getHeaders() }
      )
    ).data,

  reviewFieldVerification: async (grievanceId, verificationId, payload) =>
    (
      await API.patch(
        `/extensions/grievances/${grievanceId}/verify-field/${verificationId}/review`,
        payload,
        { headers: getHeaders() }
      )
    ).data,

  getSilentCitizens: async () =>
    (await API.get("/extensions/silent-citizens", { headers: getHeaders() })).data,

  remindSilentCitizen: async (id, flagUrgent = false) =>
    (
      await API.post(
        `/extensions/silent-citizens/${id}/remind`,
        { flagUrgent },
        { headers: getHeaders() }
      )
    ).data,

  getHotspots: async (params = {}) =>
    (
      await API.get("/extensions/hotspots", {
        params,
        headers: getHeaders(),
      })
    ).data,

  reviewInspection: async (id, status, reviewNote = "", scheduledFor = null) =>
    (
      await API.patch(
        `/extensions/hotspots/inspections/${id}`,
        { status, reviewNote, scheduledFor },
        { headers: getHeaders() }
      )
    ).data,

  runHotspotDemo: async (demo) =>
    (
      await API.post(
        "/extensions/hotspots/demo/run",
        { demo },
        { headers: getHeaders() }
      )
    ).data,

  getClock: async () =>
    (await API.get("/extensions/clock", { headers: getHeaders() })).data,

  advanceClock: async (payload) =>
    (await API.post("/extensions/clock/advance", payload, { headers: getHeaders() }))
      .data,

  resetClock: async () =>
    (await API.post("/extensions/clock/reset", {}, { headers: getHeaders() })).data,

  evaluateSla: async () =>
    (await API.post("/extensions/sla/evaluate", {}, { headers: getHeaders() })).data,
};
