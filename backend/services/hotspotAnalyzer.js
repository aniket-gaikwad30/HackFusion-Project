import crypto from "crypto";
import Grievance from "../models/Grievance.js";
import PreventiveInspection from "../models/PreventiveInspection.js";

/**
 * Rule-Based Recurring Hotspots & Possible Root Causes Engine (No AI/LLMs).
 *
 * Distinguishes:
 * A. Same incident: multiple reports of the same issue in the same/nearby location
 *    within `timeWindowDays` without an intervening repair -> grouped under ONE incidentId.
 * B. Recurring incidents: separate incidents on distinct dates (often after earlier repairs)
 *    -> counted as separate incidents; >= `minIncidents` flags a potential hotspot.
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
    return haversineMeters(aCoords.lat, aCoords.lng, bCoords.lat, bCoords.lng) <= locationToleranceMeters;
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

export async function analyzeRecurringHotspots(options = {}) {
  const timeWindowDays = Math.max(1, Number(options.timeWindowDays ?? 7));
  const locationToleranceMeters = Math.max(50, Number(options.locationToleranceMeters ?? 300));
  const minIncidents = Math.max(2, Number(options.minIncidents ?? 3));

  const grievances = await Grievance.find({
    status: { $ne: "DRAFT" },
  })
    .select(
      "referenceNumber category categoryId subcategory description location locationKey taluka coordinates status assignedDepartmentName createdAt originalSubmittedAt repairedAt resolution"
    )
    .sort({ originalSubmittedAt: 1, createdAt: 1 })
    .lean();

  // Step 1: Group grievances by category + nearby location (GPS tolerance or normalized locality)
  const spatialClusters = [];

  for (const g of grievances) {
    const gDate = g.originalSubmittedAt || g.createdAt;
    if (!gDate) continue; // Gracefully skip missing dates if any

    const catKey = normalizeText(g.categoryId || g.category || "OTHER").toUpperCase();
    const locNorm = normalizeText(g.locationKey || g.location);
    if (!locNorm && typeof g.coordinates?.lat !== "number") {
      continue; // Never invent missing locations
    }

    let targetCluster = null;
    for (const cluster of spatialClusters) {
      if (cluster.catKey !== catKey) continue;
      if (sameOrNearbyLocation(cluster.anchor, g, locationToleranceMeters)) {
        targetCluster = cluster;
        break;
      }
    }

    if (!targetCluster) {
      spatialClusters.push({
        catKey,
        anchor: g,
        items: [g],
      });
    } else {
      targetCluster.items.push(g);
    }
  }

  const incidentGroups = [];
  const singleIncidentClusters = [];
  const recurringHotspots = [];
  const mapMarkers = [];
  let unmappedCount = 0;

  // Step 2: Within each (category, locality) cluster, group reports into distinct incidents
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

      // Same incident if within timeWindowDays AND previous report wasn't already repaired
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

    // Record each distinct incident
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
          location: c.location,
          departmentName: c.assignedDepartmentName || "",
          repairedAt: c.repairedAt || c.resolution?.resolvedAt || null,
        })),
      };
      incidentGroups.push(incObj);
      return incObj;
    });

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
            citedCaseIds: items.map((c) => c.referenceNumber),
            incidentDates: formattedIncidents.map((inc) => inc.firstReportedAt),
          },
        },
        { upsert: true, returnDocument: "after" }
      );
    }

    // Build map markers using ONLY real coordinates (never invent coordinates)
    if (coords) {
      const isHotspot = episodes.length >= minIncidents;
      mapMarkers.push({
        id: isHotspot ? makeShortId("HSP", `${cluster.catKey}::${normalizeText(locLabel)}`) : formattedIncidents[0].incidentId,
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

  const inspections = await PreventiveInspection.find().sort({ createdAt: -1 }).lean();

  // Add pending inspection markers where coordinates exist
  for (const ins of inspections) {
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
  }

  // Analytics summary
  const locationCounts = new Map();
  const categoryCounts = new Map();
  for (const inc of incidentGroups) {
    locationCounts.set(inc.location, (locationCounts.get(inc.location) || 0) + 1);
    categoryCounts.set(inc.category, (categoryCounts.get(inc.category) || 0) + 1);
  }

  const topLocations = [...locationCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([location, incidents]) => ({ location, incidents }));

  const topCategories = [...categoryCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([category, incidents]) => ({ category, incidents }));

  const pendingInspectionsCount = inspections.filter((i) =>
    ["PROPOSED", "APPROVED", "SCHEDULED"].includes(i.status)
  ).length;

  return {
    config: { timeWindowDays, locationToleranceMeters, minIncidents },
    summary: {
      totalHotspots: recurringHotspots.length,
      totalDistinctIncidents: incidentGroups.length,
      singleIncidentClustersCount: singleIncidentClusters.length,
      pendingInspectionsCount,
      topLocations,
      topCategories,
      unmappedCount,
    },
    recentAlerts: recurringHotspots.slice(0, 5).map((h) => ({
      hotspotId: h.hotspotId,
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
