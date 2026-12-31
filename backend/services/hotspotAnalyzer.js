import crypto from "crypto";
import Grievance from "../models/Grievance.js";
import PreventiveInspection from "../models/PreventiveInspection.js";

/**
 * Deterministic Rule-Based Recurring Hotspots, Repair Effectiveness,
 * Cross-Category Correlation & Priority Engine (No AI/LLMs).
 */

function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function normalizeText(val) {
  return String(val || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function sameOrNearbyLocation(a, b, locationToleranceMeters) {
  const aCoords = a.coordinates;
  const bCoords = b.coordinates;
  if (
    typeof aCoords?.lat === "number" &&
    typeof aCoords?.lng === "number" &&
    typeof bCoords?.lat === "number" &&
    typeof bCoords?.lng === "number"
  ) {
    return (
      haversineMeters(aCoords.lat, aCoords.lng, bCoords.lat, bCoords.lng) <=
      locationToleranceMeters
    );
  }

  const locA = normalizeText(a.locationKey || a.location);
  const locB = normalizeText(b.locationKey || b.location);
  if (!locA || !locB || locA === "unknown" || locB === "unknown") return false;
  return locA === locB || locA.includes(locB) || locB.includes(locA);
}

/**
 * Pure rule-based root-cause hypothesis generator.
 * Never presents hypotheses as confirmed facts.
 */
export function suggestPossibleRootCauses({ category, subcategory, descriptions = [] }) {
  const text = `${category || ""} ${subcategory || ""} ${descriptions.join(" ")}`.toLowerCase();

  if (/(water|pipe|pipeline|leak|leakage|tap|supply)/i.test(text)) {
    return {
      causes: [
        "Damaged or corroded underground water pipeline",
        "Ageing distribution infrastructure with recurring joint/valve wear",
        "Excessive line pressure or surge stress after temporary patching",
      ],
      recommendedInspection:
        "Conduct pipeline pressure testing, acoustic leak survey, and joint inspection along the affected stretch.",
      defaultDepartment: "Water Supply Department",
    };
  }

  if (/(road|pothole|footpath|asphalt|surface|culvert|pavement)/i.test(text)) {
    return {
      causes: [
        "Poor road sub-base construction or inadequate compaction during prior repair",
        "Surface drainage blockage causing repeated waterlogging and erosion",
        "Suspected underground water/sewer leakage weakening the roadbed",
      ],
      recommendedInspection:
        "Perform road sub-base core check, surface drainage grading audit, and underground utility leak check.",
      defaultDepartment: "Public Works Department",
    };
  }

  if (/(streetlight|street light|electric|electricity|wire|wiring|pole|power|light)/i.test(text)) {
    return {
      causes: [
        "Damaged underground or overhead electrical wiring",
        "Faulty electrical connections, timer/relay, or corroded junction box",
        "Voltage fluctuation or moisture ingress during weather events",
      ],
      recommendedInspection:
        "Inspect feeder line insulation, junction boxes, earthing, and pole-level circuit connections.",
      defaultDepartment: "Electricity Distribution Department",
    };
  }

  if (/(drain|drainage|sewer|gutter|flood|sanitation|waste)/i.test(text)) {
    return {
      causes: [
        "Silt, plastic, or solid-waste accumulation in the main drain line",
        "Collapsed or undersized storm-water / sewer conduit",
        "Downstream backflow bottleneck",
      ],
      recommendedInspection:
        "Carry out CCTV/manual desilting inspection and downstream flow-capacity check.",
      defaultDepartment: "Sanitation Department",
    };
  }

  return {
    causes: [
      "Recurring localized wear or unresolved structural defect",
      "Temporary surface fix without addressing underlying asset condition",
    ],
    recommendedInspection:
      "Schedule an on-site engineering inspection to identify the underlying structural cause.",
    defaultDepartment: "District Grievance Coordination Cell",
  };
}

function makeShortId(prefix, seed) {
  return `${prefix}-${crypto.createHash("sha1").update(seed).digest("hex").slice(0, 6).toUpperCase()}`;
}

/**
 * 1. Historical Analysis: recurrence intervals & shortening-gap detection.
 */
function analyzeRecurrenceIntervals(incidents) {
  if (incidents.length < 2) {
    return {
      intervalsDays: [],
      avgIntervalDays: null,
      latestIntervalDays: null,
      isShorteningIntervals: false,
      frequencyTrend: "INSUFFICIENT_DATA",
    };
  }

  const intervalsDays = [];
  for (let i = 1; i < incidents.length; i++) {
    const prevT = new Date(incidents[i - 1].firstReportedAt).getTime();
    const currT = new Date(incidents[i].firstReportedAt).getTime();
    const days = Math.max(1, Math.round((currT - prevT) / (1000 * 60 * 60 * 24)));
    intervalsDays.push(days);
  }

  const avgIntervalDays = Math.round(
    intervalsDays.reduce((s, d) => s + d, 0) / intervalsDays.length
  );
  const latestIntervalDays = intervalsDays[intervalsDays.length - 1];
  const prevIntervalDays =
    intervalsDays.length >= 2 ? intervalsDays[intervalsDays.length - 2] : null;

  const isShorteningIntervals =
    prevIntervalDays !== null && latestIntervalDays <= prevIntervalDays * 0.8;

  let frequencyTrend = "STEADY";
  if (isShorteningIntervals) {
    frequencyTrend = "ACCELERATING";
  } else if (prevIntervalDays !== null && latestIntervalDays >= prevIntervalDays * 1.25) {
    frequencyTrend = "SLOWING";
  }

  return {
    intervalsDays,
    avgIntervalDays,
    latestIntervalDays,
    isShorteningIntervals,
    frequencyTrend,
  };
}

/**
 * 2. Repair Effectiveness: measure whether prior repairs prevented recurrence
 *    without assuming every subsequent issue means the repair failed.
 */
function evaluateRepairEffectivenessForGroup(incidents) {
  const repairRecords = [];

  for (let i = 0; i < incidents.length; i++) {
    const inc = incidents[i];
    if (!inc.repaired) continue;

    const repairDate = new Date(inc.repairedAt || inc.lastReportedAt || inc.firstReportedAt);
    const nextInc = incidents[i + 1] || null;
    const daysUntilNext = nextInc
      ? Math.max(
          1,
          Math.round(
            (new Date(nextInc.firstReportedAt).getTime() - repairDate.getTime()) /
              (1000 * 60 * 60 * 24)
          )
        )
      : null;

    let outcome = "EFFECTIVE_SO_FAR";
    let interpretation =
      "No subsequent similar incident observed after this repair.";

    if (daysUntilNext !== null) {
      if (daysUntilNext <= 45) {
        outcome = "SHORT_TERM_HOLD";
        interpretation = `Similar issue returned ${daysUntilNext} day(s) after repair; may indicate a temporary patch or an unaddressed deeper cause (not proof of faulty workmanship alone).`;
      } else if (daysUntilNext <= 180) {
        outcome = "RECURRED_AFTER_REPAIR";
        interpretation = `Similar issue returned ${daysUntilNext} day(s) after repair; suggests recurring stress or ageing infrastructure.`;
      } else {
        outcome = "EFFECTIVE_LONG_TERM";
        interpretation = `Repair held for ${daysUntilNext} day(s) before a new incident occurred.`;
      }
    }

    repairRecords.push({
      incidentId: inc.incidentId,
      repairedAt: repairDate,
      departmentName: inc.departmentName,
      daysUntilNextIncident: daysUntilNext,
      nextIncidentId: nextInc?.incidentId || null,
      outcome,
      interpretation,
    });
  }

  return repairRecords;
}

/**
 * 4. Hotspot Prioritisation: explainable LOW / MEDIUM / HIGH score.
 */
export function computeHotspotPriority({
  distinctIncidentCount,
  repairRecords = [],
  intervalStats = {},
  hasHighOrUrgent = false,
  hasSensitive = false,
}) {
  let score = 0;
  const reasons = [];

  if (distinctIncidentCount >= 4) {
    score += 35;
    reasons.push(`High recurrence frequency (${distinctIncidentCount} distinct incidents).`);
  } else if (distinctIncidentCount === 3) {
    score += 25;
    reasons.push("3 distinct recurring incidents recorded.");
  } else {
    score += 10;
    reasons.push(`${distinctIncidentCount} distinct incidents recorded.`);
  }

  const shortHoldCount = repairRecords.filter((r) => r.outcome === "SHORT_TERM_HOLD").length;
  const recurredCount = repairRecords.filter((r) =>
    ["SHORT_TERM_HOLD", "RECURRED_AFTER_REPAIR"].includes(r.outcome)
  ).length;

  if (shortHoldCount > 0) {
    score += 25;
    reasons.push(
      `${shortHoldCount} repair(s) followed by recurrence within 45 days (short-term hold).`
    );
  } else if (recurredCount > 0) {
    score += 15;
    reasons.push(`${recurredCount} repair(s) experienced subsequent recurrence.`);
  }

  if (intervalStats.isShorteningIntervals) {
    score += 20;
    reasons.push(
      `Time gaps between incidents are shortening (latest interval ${intervalStats.latestIntervalDays}d).`
    );
  } else if (
    typeof intervalStats.latestIntervalDays === "number" &&
    intervalStats.latestIntervalDays <= 30
  ) {
    score += 15;
    reasons.push(`Recent recurrence within ${intervalStats.latestIntervalDays} days.`);
  }

  if (hasHighOrUrgent || hasSensitive) {
    score += 20;
    reasons.push("Includes HIGH/URGENT or safety-sensitive grievances.");
  }

  const priority = score >= 65 ? "HIGH" : score >= 35 ? "MEDIUM" : "LOW";
  return { priority, priorityScore: Math.min(100, score), priorityReasons: reasons };
}

/**
 * 3. Root-Cause Correlation: detect cross-category sequences at the same/nearby location.
 */
function correlateCrossCategoryIncidents(
  incidentGroups,
  locationToleranceMeters = 300,
  correlationWindowDays = 45
) {
  const correlations = [];
  const seenPairs = new Set();

  const sorted = [...incidentGroups].sort(
    (a, b) => new Date(a.firstReportedAt) - new Date(b.firstReportedAt)
  );

  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const first = sorted[i];
      const second = sorted[j];
      if (normalizeText(first.category) === normalizeText(second.category)) continue;

      const diffDays = Math.round(
        (new Date(second.firstReportedAt).getTime() -
          new Date(first.firstReportedAt).getTime()) /
          (1000 * 60 * 60 * 24)
      );
      if (diffDays < 0 || diffDays > correlationWindowDays) continue;

      if (!sameOrNearbyLocation(first, second, locationToleranceMeters)) continue;

      const pairKey = `${first.incidentId}::${second.incidentId}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);

      const cat1 = first.category.toLowerCase();
      const cat2 = second.category.toLowerCase();
      let hypothesis = `Co-located sequence: ${first.category} followed by ${second.category} within ${diffDays} day(s); inspect for shared infrastructure impact.`;

      if (cat1.includes("water") && cat2.includes("road")) {
        hypothesis = `Possible subsurface correlation: Water Supply incident (${first.incidentId}) occurred ${diffDays} day(s) before Road/Pothole damage (${second.incidentId}) at the same locality — underground leakage may have weakened the roadbed.`;
      } else if (cat1.includes("drain") && (cat2.includes("road") || cat2.includes("health"))) {
        hypothesis = `Possible drainage correlation: Drainage issue (${first.incidentId}) preceded ${second.category} (${second.incidentId}) by ${diffDays} day(s) — waterlogging or overflow may be a contributing factor.`;
      } else if (
        (cat1.includes("electric") && cat2.includes("forest")) ||
        (cat1.includes("forest") && cat2.includes("electric"))
      ) {
        hypothesis = `Possible overhead utility correlation: ${first.category} (${first.incidentId}) and ${second.category} (${second.incidentId}) occurred within ${diffDays} day(s) at the same site.`;
      }

      correlations.push({
        correlationId: makeShortId("COR", pairKey),
        location: first.location,
        daysBetween: diffDays,
        primaryIncident: {
          incidentId: first.incidentId,
          category: first.category,
          date: first.firstReportedAt,
          cases: first.grievances.map((g) => g.referenceNumber),
        },
        secondaryIncident: {
          incidentId: second.incidentId,
          category: second.category,
          date: second.firstReportedAt,
          cases: second.grievances.map((g) => g.referenceNumber),
        },
        hypothesis,
        uncertaintyNote:
          "Statistical/temporal co-location only — field engineering verification is required to confirm causation.",
      });
    }
  }

  return correlations;
}

export async function analyzeRecurringHotspots(options = {}) {
  const timeWindowDays = Math.max(1, Number(options.timeWindowDays ?? 7));
  const locationToleranceMeters = Math.max(50, Number(options.locationToleranceMeters ?? 300));
  const minIncidents = Math.max(2, Number(options.minIncidents ?? 3));
  const now = new Date();

  const grievances = await Grievance.find({
    status: { $ne: "DRAFT" },
  })
    .select(
      "referenceNumber category categoryId subcategory description location locationKey taluka coordinates status priority sensitive assignedDepartmentName createdAt originalSubmittedAt repairedAt resolution"
    )
    .sort({ originalSubmittedAt: 1, createdAt: 1 })
    .lean();

  // Step 1: Spatial clustering by category + locality/GPS
  const spatialClusters = [];

  for (const g of grievances) {
    const gDate = g.originalSubmittedAt || g.createdAt;
    if (!gDate) continue;

    const catKey = normalizeText(g.categoryId || g.category || "OTHER").toUpperCase();
    const locNorm = normalizeText(g.locationKey || g.location);
    if (!locNorm && typeof g.coordinates?.lat !== "number") continue;

    let targetCluster = null;
    for (const cluster of spatialClusters) {
      if (cluster.catKey !== catKey) continue;
      if (sameOrNearbyLocation(cluster.anchor, g, locationToleranceMeters)) {
        targetCluster = cluster;
        break;
      }
    }

    if (!targetCluster) {
      spatialClusters.push({ catKey, anchor: g, items: [g] });
    } else {
      targetCluster.items.push(g);
    }
  }

  const incidentGroups = [];
  const singleIncidentClusters = [];
  const recurringHotspots = [];
  const allRepairRecords = [];
  const mapMarkers = [];
  let unmappedCount = 0;

  // Step 2: Temporal episode grouping & per-cluster analysis
  for (const cluster of spatialClusters) {
    const items = cluster.items.sort(
      (a, b) =>
        new Date(a.originalSubmittedAt || a.createdAt).getTime() -
        new Date(b.originalSubmittedAt || b.createdAt).getTime()
    );

    const episodes = [];
    let currentEpisode = [items[0]];

    for (let i = 1; i < items.length; i++) {
      const prev = items[i - 1];
      const curr = items[i];
      const prevDate = new Date(prev.originalSubmittedAt || prev.createdAt);
      const currDate = new Date(curr.originalSubmittedAt || curr.createdAt);
      const diffDays = (currDate - prevDate) / (1000 * 60 * 60 * 24);

      const prevWasRepaired =
        ["RESOLVED", "CLOSED"].includes(prev.status) ||
        Boolean(prev.repairedAt || prev.resolution?.resolvedAt);

      if (diffDays <= timeWindowDays && !prevWasRepaired) {
        currentEpisode.push(curr);
      } else {
        episodes.push(currentEpisode);
        currentEpisode = [curr];
      }
    }
    episodes.push(currentEpisode);

    const sample = items[0];
    const catLabel = sample.category || sample.categoryId || "OTHER";
    const locLabel = sample.location || sample.locationKey || "Unknown location";
    const validCoordItem = items.find(
      (x) => typeof x.coordinates?.lat === "number" && typeof x.coordinates?.lng === "number"
    );
    const coords = validCoordItem ? validCoordItem.coordinates : null;

    const formattedIncidents = episodes.map((ep, idx) => {
      const first = ep[0];
      const last = ep[ep.length - 1];
      const incDate = first.originalSubmittedAt || first.createdAt;
      const repairedItem = ep.find(
        (x) => ["RESOLVED", "CLOSED"].includes(x.status) || x.repairedAt || x.resolution?.resolvedAt
      );
      const incidentId = makeShortId(
        "INC",
        `${cluster.catKey}::${locLabel}::${idx}::${first.referenceNumber}`
      );
      const incObj = {
        incidentId,
        category: catLabel,
        categoryId: sample.categoryId || "",
        location: locLabel,
        taluka: sample.taluka || "Nanded",
        coordinates: coords,
        firstReportedAt: incDate,
        lastReportedAt: last.originalSubmittedAt || last.createdAt,
        reportCount: ep.length,
        repaired: Boolean(repairedItem),
        repairedAt:
          repairedItem?.repairedAt || repairedItem?.resolution?.resolvedAt || null,
        departmentName:
          sample.assignedDepartmentName || "District Coordination Cell",
        grievances: ep.map((c) => ({
          _id: c._id,
          referenceNumber: c.referenceNumber,
          date: c.originalSubmittedAt || c.createdAt,
          description: c.description || "",
          status: c.status,
          priority: c.priority || "MEDIUM",
          location: c.location,
          departmentName: c.assignedDepartmentName || "",
          repairedAt: c.repairedAt || c.resolution?.resolvedAt || null,
        })),
      };
      incidentGroups.push(incObj);
      return incObj;
    });

    const repairRecords = evaluateRepairEffectivenessForGroup(formattedIncidents);
    allRepairRecords.push(...repairRecords);

    if (episodes.length === 1 && items.length >= 2) {
      singleIncidentClusters.push({
        clusterKey: `${cluster.catKey}::${normalizeText(locLabel)}`,
        incidentId: formattedIncidents[0].incidentId,
        category: catLabel,
        location: locLabel,
        taluka: sample.taluka || "Nanded",
        coordinates: coords,
        reportCount: items.length,
        episodeCount: 1,
        patternType: "SINGLE_INCIDENT_MULTIPLE_REPORTS",
        explanation: `${items.length} reports arrived within ${timeWindowDays} days with no intervening completed repair. Grouped under ${formattedIncidents[0].incidentId} as ONE incident (not a recurring hotspot).`,
        cases: items.map((c) => ({
          referenceNumber: c.referenceNumber,
          date: c.originalSubmittedAt || c.createdAt,
          description: c.description || "",
          status: c.status,
          location: c.location,
        })),
      });
    }

    if (episodes.length >= minIncidents) {
      const hotspotKey = `${cluster.catKey}::${normalizeText(locLabel)}`;
      const hotspotId = makeShortId("HSP", hotspotKey);
      const ruleResult = suggestPossibleRootCauses({
        category: catLabel,
        subcategory: sample.subcategory,
        descriptions: items.map((x) => x.description || ""),
      });
      const intervalStats = analyzeRecurrenceIntervals(formattedIncidents);
      const priorityInfo = computeHotspotPriority({
        distinctIncidentCount: episodes.length,
        repairRecords,
        intervalStats,
        hasHighOrUrgent: items.some((x) => ["HIGH", "URGENT"].includes(x.priority)),
        hasSensitive: items.some((x) => Boolean(x.sensitive)),
      });

      const departmentName =
        sample.assignedDepartmentName || ruleResult.defaultDepartment;
      const possibleRootCause = `${ruleResult.causes[0]} (observed across ${episodes.length} separate incidents at ${locLabel}).`;
      const uncertaintyNote = `Hypothesis only (not confirmed fact): ${episodes.length} separate incidents across ${items.length} citizen reports suggest an underlying recurring issue, but on-site engineering inspection is required to confirm the root cause.`;
      const proposedAction = `Preventive Inspection (${departmentName}): ${ruleResult.recommendedInspection}`;

      const hotspotRecord = {
        hotspotId,
        hotspotKey,
        category: catLabel,
        categoryId: sample.categoryId || "",
        subcategory: sample.subcategory || "",
        departmentName,
        location: locLabel,
        taluka: sample.taluka || "Nanded",
        coordinates: coords,
        reportCount: items.length,
        episodeCount: episodes.length,
        distinctIncidentCount: episodes.length,
        patternType: "RECURRING_HOTSPOT",
        priority: priorityInfo.priority,
        priorityScore: priorityInfo.priorityScore,
        priorityReasons: priorityInfo.priorityReasons,
        intervalStats,
        repairRecords,
        possibleRootCause,
        possibleRootCauses: ruleResult.causes,
        uncertaintyNote,
        proposedAction,
        incidents: formattedIncidents,
        cases: items.map((c) => ({
          _id: c._id,
          referenceNumber: c.referenceNumber,
          date: c.originalSubmittedAt || c.createdAt,
          repairedAt: c.repairedAt || c.resolution?.resolvedAt || null,
          description: c.description || "",
          status: c.status,
          location: c.location,
          departmentName: c.assignedDepartmentName || departmentName,
        })),
      };

      recurringHotspots.push(hotspotRecord);

      await PreventiveInspection.findOneAndUpdate(
        { hotspotKey },
        {
          $setOnInsert: {
            hotspotKey,
            category: catLabel,
            categoryId: sample.categoryId || "",
            location: locLabel,
            taluka: sample.taluka || "Nanded",
            possibleRootCause,
            uncertaintyNote,
            proposedAction,
            status: "PROPOSED",
          },
          $set: {
            hotspotId,
            departmentName,
            coordinates: coords,
            distinctIncidentCount: episodes.length,
            possibleRootCauses: ruleResult.causes,
            priority: priorityInfo.priority,
            priorityScore: priorityInfo.priorityScore,
            priorityReasons: priorityInfo.priorityReasons,
            citedCaseIds: items.map((c) => c.referenceNumber),
            incidentDates: formattedIncidents.map((inc) => inc.firstReportedAt),
          },
        },
        { upsert: true, returnDocument: "after" }
      );
    }

    if (coords) {
      const isHotspot = episodes.length >= minIncidents;
      mapMarkers.push({
        id: isHotspot
          ? makeShortId("HSP", `${cluster.catKey}::${normalizeText(locLabel)}`)
          : formattedIncidents[0].incidentId,
        type: isHotspot ? "HOTSPOT" : "INCIDENT",
        lat: coords.lat,
        lng: coords.lng,
        location: locLabel,
        category: catLabel,
        incidentCount: episodes.length,
        reportCount: items.length,
      });
    } else {
      unmappedCount += items.length;
    }
  }

  // Sort hotspots by priorityScore descending
  recurringHotspots.sort((a, b) => b.priorityScore - a.priorityScore);

  // Step 3: Cross-category correlations
  const crossCategoryCorrelations = correlateCrossCategoryIncidents(
    incidentGroups,
    locationToleranceMeters,
    45
  );

  // Step 4: Inspection monitoring & overdue/post-inspection recurrence tracking
  const rawInspections = await PreventiveInspection.find().sort({ createdAt: -1 }).lean();
  const inspections = rawInspections.map((ins) => {
    const isScheduledOverdue =
      ins.status === "SCHEDULED" &&
      ins.scheduledFor &&
      new Date(ins.scheduledFor).getTime() < now.getTime();
    const isApprovedUnscheduledOverdue =
      ins.status === "APPROVED" &&
      ins.reviewedAt &&
      (now.getTime() - new Date(ins.reviewedAt).getTime()) / (1000 * 60 * 60 * 24) > 7;
    const isOverdue = Boolean(isScheduledOverdue || isApprovedUnscheduledOverdue);

    let recurrenceAfterInspectionCount = 0;
    if (ins.status === "COMPLETED" && ins.completedAt) {
      const compTime = new Date(ins.completedAt).getTime();
      recurrenceAfterInspectionCount = incidentGroups.filter(
        (inc) =>
          normalizeText(`${inc.categoryId || inc.category}::${inc.location}`) ===
            normalizeText(ins.hotspotKey) &&
          new Date(inc.firstReportedAt).getTime() > compTime
      ).length;
    }

    if (
      ["PROPOSED", "APPROVED", "SCHEDULED"].includes(ins.status) &&
      typeof ins.coordinates?.lat === "number" &&
      typeof ins.coordinates?.lng === "number"
    ) {
      mapMarkers.push({
        id: ins.hotspotId || String(ins._id),
        type: "PENDING_INSPECTION",
        lat: ins.coordinates.lat,
        lng: ins.coordinates.lng,
        location: ins.location,
        category: ins.category,
        status: ins.status,
      });
    }

    return {
      ...ins,
      isOverdue,
      recurrenceAfterInspectionCount,
    };
  });

  // Step 5: Historical monthly trends, repair effectiveness & inspection performance summaries
  const monthlyMap = new Map();
  for (const inc of incidentGroups) {
    const d = new Date(inc.firstReportedAt);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const entry = monthlyMap.get(key) || { month: key, incidents: 0, reports: 0 };
    entry.incidents += 1;
    entry.reports += inc.reportCount;
    monthlyMap.set(key, entry);
  }
  const historicalTrends = [...monthlyMap.values()].sort((a, b) =>
    a.month.localeCompare(b.month)
  );

  const sustainedRepairs = allRepairRecords.filter((r) =>
    ["EFFECTIVE_SO_FAR", "EFFECTIVE_LONG_TERM"].includes(r.outcome)
  ).length;
  const recurredRepairs = allRepairRecords.filter((r) =>
    ["SHORT_TERM_HOLD", "RECURRED_AFTER_REPAIR"].includes(r.outcome)
  ).length;
  const daysArr = allRepairRecords
    .map((r) => r.daysUntilNextIncident)
    .filter((d) => typeof d === "number");

  const repairEffectivenessSummary = {
    totalRepairedIncidents: allRepairRecords.length,
    sustainedWithoutRecurrence: sustainedRepairs,
    recurredAfterRepair: recurredRepairs,
    shortTermHoldCount: allRepairRecords.filter((r) => r.outcome === "SHORT_TERM_HOLD").length,
    averageDaysToRecurrence: daysArr.length
      ? Math.round(daysArr.reduce((s, d) => s + d, 0) / daysArr.length)
      : null,
    sustainedRatePercent: allRepairRecords.length
      ? Math.round((sustainedRepairs / allRepairRecords.length) * 100)
      : null,
  };

  const inspectionPerformance = {
    total: inspections.length,
    proposed: inspections.filter((i) => i.status === "PROPOSED").length,
    approved: inspections.filter((i) => i.status === "APPROVED").length,
    scheduled: inspections.filter((i) => i.status === "SCHEDULED").length,
    completed: inspections.filter((i) => i.status === "COMPLETED").length,
    rejected: inspections.filter((i) => ["REJECTED", "DISMISSED"].includes(i.status)).length,
    overdueCount: inspections.filter((i) => i.isOverdue).length,
    recurrenceAfterCompletedCount: inspections.filter(
      (i) => i.recurrenceAfterInspectionCount > 0
    ).length,
  };

  const locationCounts = new Map();
  const categoryCounts = new Map();
  const departmentCounts = new Map();
  for (const inc of incidentGroups) {
    locationCounts.set(inc.location, (locationCounts.get(inc.location) || 0) + 1);
    categoryCounts.set(inc.category, (categoryCounts.get(inc.category) || 0) + 1);
    departmentCounts.set(inc.departmentName, (departmentCounts.get(inc.departmentName) || 0) + 1);
  }

  const topLocations = [...locationCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([location, incidents]) => ({ location, incidents }));

  const topCategories = [...categoryCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([category, incidents]) => ({ category, incidents }));

  const topDepartments = [...departmentCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([department, incidents]) => ({ department, incidents }));

  return {
    config: { timeWindowDays, locationToleranceMeters, minIncidents },
    summary: {
      totalHotspots: recurringHotspots.length,
      highPriorityHotspots: recurringHotspots.filter((h) => h.priority === "HIGH").length,
      totalDistinctIncidents: incidentGroups.length,
      singleIncidentClustersCount: singleIncidentClusters.length,
      pendingInspectionsCount:
        inspectionPerformance.proposed +
        inspectionPerformance.approved +
        inspectionPerformance.scheduled,
      topLocations,
      topCategories,
      topDepartments,
      unmappedCount,
    },
    historicalTrends,
    repairEffectivenessSummary,
    inspectionPerformance,
    crossCategoryCorrelations,
    recentAlerts: recurringHotspots.slice(0, 5).map((h) => ({
      hotspotId: h.hotspotId,
      priority: h.priority,
      category: h.category,
      location: h.location,
      distinctIncidentCount: h.distinctIncidentCount,
      possibleRootCause: h.possibleRootCause,
    })),
    incidentGroups,
    singleIncidentClusters,
    recurringHotspots,
    inspections,
    mapMarkers,
  };
}
