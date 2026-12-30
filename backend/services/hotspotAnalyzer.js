import Grievance from "../models/Grievance.js";
import PreventiveInspection from "../models/PreventiveInspection.js";
import { retrieveDocuments } from "../config/rag.js";

/**
 * Extension 06: Recurring hotspots and possible root causes.
 * Separates repeated incidents over time (after earlier repairs) from several reports of one active incident.
 */

const SINGLE_INCIDENT_WINDOW_DAYS = 7;

export async function analyzeRecurringHotspots() {
  const grievances = await Grievance.find({
    status: { $ne: "DRAFT" },
  })
    .select(
      "referenceNumber category categoryId subcategory location locationKey taluka status createdAt originalSubmittedAt repairedAt resolution"
    )
    .sort({ createdAt: 1 })
    .lean();

  // Group by (category/categoryId + locationKey)
  const groups = new Map();

  for (const g of grievances) {
    const catKey = (g.categoryId || g.category || "OTHER").toUpperCase();
    const locKey = (g.locationKey || g.location || "unknown").trim().toLowerCase();
    const key = `${catKey}::${locKey}`;
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key).push(g);
  }

  const singleIncidentClusters = [];
  const recurringHotspots = [];

  for (const [key, items] of groups.entries()) {
    if (items.length < 2) continue;

    // Sort chronologically by originalSubmittedAt || createdAt
    items.sort(
      (a, b) =>
        new Date(a.originalSubmittedAt || a.createdAt).getTime() -
        new Date(b.originalSubmittedAt || b.createdAt).getTime()
    );

    // Cluster items into temporal episodes:
    // Reports within SINGLE_INCIDENT_WINDOW_DAYS of each other with no prior resolved repair between them
    // belong to ONE incident episode.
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

      if (diffDays <= SINGLE_INCIDENT_WINDOW_DAYS && !prevWasRepaired) {
        currentEpisode.push(curr);
      } else {
        episodes.push(currentEpisode);
        currentEpisode = [curr];
      }
    }
    episodes.push(currentEpisode);

    const sample = items[0];

    if (episodes.length === 1 && items.length >= 2) {
      // Several reports of ONE incident
      singleIncidentClusters.push({
        clusterKey: key,
        category: sample.category || sample.categoryId,
        location: sample.location || sample.locationKey,
        taluka: sample.taluka || "Nanded",
        reportCount: items.length,
        episodeCount: 1,
        patternType: "SINGLE_INCIDENT_MULTIPLE_REPORTS",
        explanation: `${items.length} reports arrived within a ${SINGLE_INCIDENT_WINDOW_DAYS}-day window with no intervening completed repair. This indicates multiple citizens reporting the same active incident, NOT a recurring infrastructure failure.`,
        cases: items.map((c) => ({
          referenceNumber: c.referenceNumber,
          date: c.originalSubmittedAt || c.createdAt,
          status: c.status,
          location: c.location,
        })),
      });
    } else if (episodes.length >= 2) {
      // Separate incidents over time (recurring hotspot!)
      const catLabel = sample.subcategory || sample.category || "Civic issue";
      const possibleRootCause =
        catLabel.toLowerCase().includes("pipe") ||
        catLabel.toLowerCase().includes("water") ||
        catLabel.toLowerCase().includes("road") ||
        catLabel.toLowerCase().includes("pothole")
          ? `Repeated ${catLabel} incidents across ${episodes.length} distinct time periods at ${sample.location} may point to an underlying damaged underground pipe or sub-base failure.`
          : `Repeated ${catLabel} incidents across ${episodes.length} separate episodes at ${sample.location} suggest a systemic or structural root cause rather than an isolated event.`;

      const uncertaintyNote = `Uncertainty: Observed ${episodes.length} separate episodes across ${items.length} total cases, but field excavation/root-cause inspection is required to confirm whether the cause is a shared underground asset or external wear.`;

      const proposedAction = `Propose Preventive Inspection: Structural & root-cause inspection of ${sample.location} (${sample.taluka || "Nanded"}) covering ${catLabel}.`;

      let ragHistoricalMatches = [];
      try {
        const docs = await retrieveDocuments(`${catLabel} ${sample.location} ${sample.taluka || "Nanded"}`, 2);
        ragHistoricalMatches = docs.map((d) => ({
          source: d.metadata?.source || "Historical Archive",
          score: d.score,
          excerpt: String(d.text || "").slice(0, 180),
        }));
      } catch {
        // RAG optional when Qdrant is not initialized
      }

      recurringHotspots.push({
        hotspotKey: key,
        category: sample.category || sample.categoryId,
        categoryId: sample.categoryId || "",
        location: sample.location || sample.locationKey,
        taluka: sample.taluka || "Nanded",
        reportCount: items.length,
        episodeCount: episodes.length,
        patternType: "RECURRING_HOTSPOT",
        possibleRootCause,
        uncertaintyNote,
        proposedAction,
        ragHistoricalMatches,
        cases: items.map((c) => ({
          referenceNumber: c.referenceNumber,
          date: c.originalSubmittedAt || c.createdAt,
          repairedAt: c.repairedAt || c.resolution?.resolvedAt || null,
          status: c.status,
          location: c.location,
        })),
      });

      // Upsert proposed preventive inspection
      await PreventiveInspection.findOneAndUpdate(
        { hotspotKey: key },
        {
          $setOnInsert: {
            hotspotKey: key,
            category: sample.category || sample.categoryId || "OTHER",
            categoryId: sample.categoryId || "",
            location: sample.location || sample.locationKey,
            taluka: sample.taluka || "Nanded",
            possibleRootCause,
            uncertaintyNote,
            proposedAction,
            status: "PROPOSED",
          },
          $set: {
            citedCaseIds: items.map((c) => c.referenceNumber),
            incidentDates: items.map((c) => c.originalSubmittedAt || c.createdAt),
          },
        },
        { upsert: true, new: true }
      );
    }
  }

  const inspections = await PreventiveInspection.find().sort({ createdAt: -1 }).lean();

  return {
    singleIncidentClusters,
    recurringHotspots,
    inspections,
  };
}
