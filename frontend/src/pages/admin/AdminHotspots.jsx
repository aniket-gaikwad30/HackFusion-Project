import { useState, useEffect, useCallback, useMemo } from "react";
import { extensionsService } from "../../services/extensionsService";

function HotspotGeoMap({ markers = [], onSelectMarker }) {
  const [hovered, setHovered] = useState(null);

  if (!markers.length) {
    return (
      <div className="h-64 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-xs text-slate-500">
        No coordinate-tagged incidents or hotspots to display yet. (Text-only locations are never invented.)
      </div>
    );
  }

  // Compute bounding box from actual coordinates
  const lats = markers.map((m) => m.lat);
  const lngs = markers.map((m) => m.lng);
  const minLat = Math.min(...lats) - 0.015;
  const maxLat = Math.max(...lats) + 0.015;
  const minLng = Math.min(...lngs) - 0.015;
  const maxLng = Math.max(...lngs) + 0.015;

  const project = (lat, lng) => {
    const x = ((lng - minLng) / Math.max(0.001, maxLng - minLng)) * 740 + 30;
    const y = 310 - ((lat - minLat) / Math.max(0.001, maxLat - minLat)) * 270;
    return { x, y };
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-rose-600 inline-block" /> Recurring Hotspot
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-amber-500 inline-block" /> Pending Inspection
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-blue-600 inline-block" /> Individual Incident
        </span>
      </div>

      <div className="relative rounded-xl border border-slate-200 bg-slate-900 overflow-hidden">
        <svg viewBox="0 0 800 340" className="w-full h-72">
          {/* Subtle coordinate grid */}
          {[60, 120, 180, 240, 300].map((y) => (
            <line key={y} x1="0" y1={y} x2="800" y2={y} stroke="#1e293b" strokeWidth="1" />
          ))}
          {[100, 200, 300, 400, 500, 600, 700].map((x) => (
            <line key={x} x1={x} y1="0" x2={x} y2="340" stroke="#1e293b" strokeWidth="1" />
          ))}

          <text x="16" y="24" fill="#94a3b8" fontSize="11" fontFamily="monospace">
            Nanded Geographical Coordinate Plot (Actual GPS Coordinates Only)
          </text>

          {markers.map((m, idx) => {
            const { x, y } = project(m.lat, m.lng);
            const fill =
              m.type === "HOTSPOT"
                ? "#e11d48"
                : m.type === "PENDING_INSPECTION"
                  ? "#f59e0b"
                  : "#2563eb";
            const radius = m.type === "HOTSPOT" ? 11 : m.type === "PENDING_INSPECTION" ? 8 : 7;

            return (
              <g
                key={`${m.type}-${m.id}-${idx}`}
                className="cursor-pointer"
                onMouseEnter={() => setHovered({ ...m, x, y })}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onSelectMarker?.(m)}
              >
                {m.type === "HOTSPOT" && (
                  <circle cx={x} cy={y} r={18} fill="#e11d48" fillOpacity="0.22" />
                )}
                <circle cx={x} cy={y} r={radius} fill={fill} stroke="#ffffff" strokeWidth="2" />
                <text
                  x={x + 14}
                  y={y + 4}
                  fill="#e2e8f0"
                  fontSize="10"
                  fontFamily="sans-serif"
                >
                  {m.location.split(",")[0]}
                </text>
              </g>
            );
          })}
        </svg>

        {hovered && (
          <div className="absolute bottom-3 left-3 bg-white/95 backdrop-blur border border-slate-200 rounded-lg px-3 py-2 text-xs shadow-lg max-w-xs">
            <p className="font-bold text-slate-900">
              {hovered.id} · {hovered.type.replace("_", " ")}
            </p>
            <p className="text-slate-700">{hovered.location}</p>
            <p className="text-slate-500">
              {hovered.category} · GPS: {hovered.lat.toFixed(4)}, {hovered.lng.toFixed(4)}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AdminHotspots() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);

  // Configurable detection parameters
  const [timeWindowDays, setTimeWindowDays] = useState(7);
  const [locationToleranceMeters, setLocationToleranceMeters] = useState(300);
  const [minIncidents, setMinIncidents] = useState(3);

  // Filters
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [locationFilter, setLocationFilter] = useState("ALL");

  // Selected hotspot modal/drawer & inspection schedule date
  const [selectedHotspot, setSelectedHotspot] = useState(null);
  const [scheduleDates, setScheduleDates] = useState({});

  const loadHotspots = useCallback(async () => {
    setLoading(true);
    try {
      const res = await extensionsService.getHotspots({
        timeWindowDays,
        locationToleranceMeters,
        minIncidents,
      });
      setData(res);
    } catch (err) {
      setFeedback({ type: "error", text: err.response?.data?.message || err.message });
    } finally {
      setLoading(false);
    }
  }, [timeWindowDays, locationToleranceMeters, minIncidents]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await extensionsService.getHotspots({
          timeWindowDays,
          locationToleranceMeters,
          minIncidents,
        });
        if (!cancelled) {
          setData(res);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setFeedback({ type: "error", text: err.response?.data?.message || err.message });
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [timeWindowDays, locationToleranceMeters, minIncidents]);

  const handleRunDemo = async (demo) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await extensionsService.runHotspotDemo(demo);
      setData(res.report);
      setFeedback({
        type: "success",
        text:
          demo === "demo1"
            ? "Demo 1 executed (SAMPLE DATA): 3 close-date reports of one leak grouped into 1 incident — NO recurring hotspot flagged."
            : "Demo 2 executed (SAMPLE DATA): 3 separate leaks in Sept, Oct & Dec with earlier repairs detected as 3 incidents, 1 Recurring Hotspot, possible pipeline causes & preventive inspection.",
      });
    } catch (err) {
      setFeedback({ type: "error", text: err.response?.data?.message || err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleInspectionDecision = async (inspectionId, status) => {
    setBusy(true);
    try {
      const scheduledFor = scheduleDates[inspectionId] || null;
      await extensionsService.reviewInspection(
        inspectionId,
        status,
        `Officer marked inspection as ${status}`,
        scheduledFor
      );
      setFeedback({ type: "success", text: `Preventive inspection updated to ${status}.` });
      await loadHotspots();
    } catch (err) {
      setFeedback({ type: "error", text: err.response?.data?.message || err.message });
    } finally {
      setBusy(false);
    }
  };

  const categories = useMemo(() => {
    const set = new Set((data?.incidentGroups || []).map((i) => i.category).filter(Boolean));
    return ["ALL", ...set];
  }, [data]);

  const locations = useMemo(() => {
    const set = new Set((data?.incidentGroups || []).map((i) => i.location).filter(Boolean));
    return ["ALL", ...set];
  }, [data]);

  const filteredHotspots = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.recurringHotspots || []).filter((h) => {
      if (categoryFilter !== "ALL" && h.category !== categoryFilter) return false;
      if (locationFilter !== "ALL" && h.location !== locationFilter) return false;
      if (
        q &&
        !`${h.hotspotId} ${h.location} ${h.category} ${h.possibleRootCause}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data, search, categoryFilter, locationFilter]);

  const summary = data?.summary || {};
  const repairEff = data?.repairEffectivenessSummary || {};
  const inspPerf = data?.inspectionPerformance || {};
  const trends = data?.historicalTrends || [];
  const correlations = data?.crossCategoryCorrelations || [];
  const maxTrendInc = Math.max(1, ...trends.map((t) => t.incidents || 0));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Recurring Hotspots & Possible Root Causes
          </h2>
          <p className="text-sm text-slate-500">
            Pure rule-based incident grouping, recurring hotspot detection, root-cause hypotheses, and officer-approved preventive inspections.
          </p>
        </div>
        <button
          onClick={loadHotspots}
          disabled={loading || busy}
          className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800"
        >
          {loading ? "Analyzing..." : "Re-run Rule Engine"}
        </button>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-xl text-sm font-medium ${
            feedback.type === "error"
              ? "bg-rose-50 text-rose-800 border border-rose-200"
              : "bg-emerald-50 text-emerald-800 border border-emerald-200"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Analytics Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500 font-medium">Total Recurring Hotspots</p>
          <p className="text-2xl font-bold text-rose-600 mt-1">{summary.totalHotspots ?? 0}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {summary.highPriorityHotspots ?? 0} High Priority
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500 font-medium">Distinct Incidents</p>
          <p className="text-2xl font-bold text-blue-600 mt-1">
            {summary.totalDistinctIncidents ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {summary.singleIncidentClustersCount ?? 0} multi-report cluster(s)
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500 font-medium">Repair Sustained Rate</p>
          <p className="text-2xl font-bold text-emerald-600 mt-1">
            {repairEff.sustainedRatePercent !== null && repairEff.sustainedRatePercent !== undefined
              ? `${repairEff.sustainedRatePercent}%`
              : "N/A"}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {repairEff.recurredAfterRepair ?? 0} recurred after repair
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500 font-medium">Pending Inspections</p>
          <p className="text-2xl font-bold text-amber-600 mt-1">
            {summary.pendingInspectionsCount ?? 0}
          </p>
          <p className="text-[11px] text-rose-600 mt-0.5">
            {inspPerf.overdueCount ?? 0} overdue · {inspPerf.completed ?? 0} completed
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500 font-medium">Cross-Category Links</p>
          <p className="text-2xl font-bold text-purple-600 mt-1">{correlations.length}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Co-located sequences
          </p>
        </div>
      </div>

      {/* Historical Trends & Repair Effectiveness */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <h3 className="text-xs font-bold uppercase text-slate-500">
            Historical Monthly Incident Frequency
          </h3>
          {trends.length === 0 ? (
            <p className="text-xs text-slate-400">No historical incident trend data yet.</p>
          ) : (
            <div className="space-y-2">
              {trends.map((t) => (
                <div key={t.month} className="flex items-center gap-3 text-xs">
                  <span className="font-mono w-16 text-slate-600">{t.month}</span>
                  <div className="flex-1 bg-slate-100 rounded-full h-3 overflow-hidden">
                    <div
                      className="bg-blue-600 h-full rounded-full"
                      style={{ width: `${Math.round((t.incidents / maxTrendInc) * 100)}%` }}
                    />
                  </div>
                  <span className="font-semibold text-slate-800 w-24 text-right">
                    {t.incidents} inc ({t.reports} rep)
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2 text-xs">
          <h3 className="text-xs font-bold uppercase text-slate-500">
            Repair Effectiveness &amp; Recurrence Monitoring
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-slate-50 p-2.5 rounded-lg">
              <p className="text-slate-500">Repaired Incidents Tracked</p>
              <p className="font-bold text-slate-900 text-base">{repairEff.totalRepairedIncidents ?? 0}</p>
            </div>
            <div className="bg-emerald-50 p-2.5 rounded-lg">
              <p className="text-emerald-700">Sustained (No Recurrence)</p>
              <p className="font-bold text-emerald-900 text-base">{repairEff.sustainedWithoutRecurrence ?? 0}</p>
            </div>
            <div className="bg-amber-50 p-2.5 rounded-lg">
              <p className="text-amber-700">Short-Term Hold (&le;45d)</p>
              <p className="font-bold text-amber-900 text-base">{repairEff.shortTermHoldCount ?? 0}</p>
            </div>
            <div className="bg-slate-50 p-2.5 rounded-lg">
              <p className="text-slate-500">Avg Days to Recurrence</p>
              <p className="font-bold text-slate-900 text-base">
                {repairEff.averageDaysToRecurrence !== null && repairEff.averageDaysToRecurrence !== undefined
                  ? `${repairEff.averageDaysToRecurrence}d`
                  : "—"}
              </p>
            </div>
          </div>
          <p className="text-[11px] text-slate-500">
            Note: A subsequent complaint after repair does not automatically mean faulty workmanship; it may reflect external stress or an unaddressed subsurface cause.
          </p>
        </div>
      </div>

      {/* Frequently Affected Locations & Categories + Recent Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
          <h3 className="text-xs font-bold uppercase text-slate-500">
            Frequently Affected Locations
          </h3>
          {(summary.topLocations || []).length === 0 ? (
            <p className="text-xs text-slate-400">No incident data yet.</p>
          ) : (
            summary.topLocations.map((l) => (
              <div key={l.location} className="flex justify-between text-xs">
                <span className="text-slate-700 truncate pr-2">{l.location}</span>
                <span className="font-bold text-slate-900">{l.incidents} inc</span>
              </div>
            ))
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
          <h3 className="text-xs font-bold uppercase text-slate-500">
            Top Affected Categories
          </h3>
          {(summary.topCategories || []).length === 0 ? (
            <p className="text-xs text-slate-400">No category data yet.</p>
          ) : (
            summary.topCategories.map((c) => (
              <div key={c.category} className="flex justify-between text-xs">
                <span className="text-slate-700 truncate pr-2">{c.category}</span>
                <span className="font-bold text-slate-900">{c.incidents} inc</span>
              </div>
            ))
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
          <h3 className="text-xs font-bold uppercase text-slate-500">
            Recent Hotspot Alerts
          </h3>
          {(data?.recentAlerts || []).length === 0 ? (
            <p className="text-xs text-slate-400">No hotspot alerts triggered.</p>
          ) : (
            data.recentAlerts.map((a) => (
              <div key={a.hotspotId} className="text-xs bg-rose-50 border border-rose-200 rounded p-2">
                <p className="font-bold text-rose-900">
                  {a.hotspotId}: {a.category} @ {a.location}
                </p>
                <p className="text-rose-800">{a.distinctIncidentCount} distinct incidents</p>
              </div>
            ))
          )}
        </div>
      </div>

      {/* DEMO CHECK Section */}
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-amber-950">
              DEMO CHECK — SAMPLE DATA (Executes Actual Rule-Based Logic)
            </h3>
            <p className="text-xs text-amber-900">
              Demo 1 inserts 3 reports of 1 leak within 2 days. Demo 2 inserts 3 separate leaks in Sept, Oct &amp; Dec with earlier repairs.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => handleRunDemo("demo1")}
              disabled={busy}
              className="px-3 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              Run Demo 1 (Same Incident)
            </button>
            <button
              onClick={() => handleRunDemo("demo2")}
              disabled={busy}
              className="px-3 py-2 text-xs font-semibold bg-rose-600 text-white rounded-lg hover:bg-rose-700 disabled:opacity-50"
            >
              Run Demo 2 (Sept/Oct/Dec Hotspot)
            </button>
          </div>
        </div>
      </div>

      {/* Filters & Configurable Rule Tolerances */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 md:grid-cols-6 gap-3 text-xs">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search hotspot ID, location, cause..."
          className="md:col-span-2 border border-slate-300 rounded-lg px-3 py-2"
        />
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="border border-slate-300 rounded-lg px-3 py-2"
        >
          {categories.map((c) => (
            <option key={c} value={c}>
              Category: {c}
            </option>
          ))}
        </select>
        <select
          value={locationFilter}
          onChange={(e) => setLocationFilter(e.target.value)}
          className="border border-slate-300 rounded-lg px-3 py-2"
        >
          {locations.map((l) => (
            <option key={l} value={l}>
              Location: {l}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 border border-slate-200 rounded-lg px-2.5 py-1.5">
          <span className="text-slate-500">Window(d):</span>
          <input
            type="number"
            min={1}
            max={30}
            value={timeWindowDays}
            onChange={(e) => setTimeWindowDays(Number(e.target.value) || 7)}
            className="w-12 font-bold text-slate-900"
          />
        </label>
        <label className="flex items-center gap-1.5 border border-slate-200 rounded-lg px-2.5 py-1.5">
          <span className="text-slate-500">Min Inc:</span>
          <input
            type="number"
            min={2}
            max={10}
            value={minIncidents}
            onChange={(e) => setMinIncidents(Number(e.target.value) || 3)}
            className="w-12 font-bold text-slate-900"
          />
          <span className="text-slate-400">({locationToleranceMeters}m)</span>
          <input
            type="hidden"
            value={locationToleranceMeters}
            onChange={(e) => setLocationToleranceMeters(Number(e.target.value) || 300)}
          />
        </label>
      </div>

      {/* Geographical Hotspot Map */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-slate-900">Geographical Hotspot Map</h3>
          {summary.unmappedCount > 0 && (
            <span className="text-xs text-slate-500">
              {summary.unmappedCount} text-only grievance(s) without GPS coordinates omitted from map
            </span>
          )}
        </div>
        <HotspotGeoMap
          markers={data?.mapMarkers || []}
          onSelectMarker={(m) => {
            const match = (data?.recurringHotspots || []).find((h) => h.hotspotId === m.id);
            if (match) setSelectedHotspot(match);
          }}
        />
      </div>

      {/* Same-Incident Clusters (NOT Hotspots) */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <h3 className="font-bold text-slate-900">
          Grouped Single Incidents — Multiple Reports of 1 Incident ({(data?.singleIncidentClusters || []).length})
        </h3>
        {(data?.singleIncidentClusters || []).length === 0 ? (
          <p className="text-xs text-slate-500">No multi-report single-incident clusters detected.</p>
        ) : (
          <div className="space-y-2">
            {data.singleIncidentClusters.map((c) => (
              <div key={c.clusterKey} className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs space-y-1">
                <p className="font-bold text-blue-950">
                  {c.incidentId} · {c.category} @ {c.location} ({c.reportCount} reports → 1 Incident, NO Hotspot)
                </p>
                <p className="text-blue-900">{c.explanation}</p>
                <p className="text-slate-600">
                  Grievances: {c.cases.map((x) => x.referenceNumber).join(", ")}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recurring Hotspots List */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <h3 className="font-bold text-slate-900">
          Detected Recurring Hotspots ({filteredHotspots.length})
        </h3>
        {filteredHotspots.length === 0 ? (
          <p className="text-xs text-slate-500">
            No recurring hotspots match the current threshold ({minIncidents}+ distinct incidents) and filters.
          </p>
        ) : (
          <div className="space-y-3">
            {filteredHotspots.map((h) => (
              <div
                key={h.hotspotId}
                onClick={() => setSelectedHotspot(h)}
                className="border border-rose-200 bg-rose-50/40 hover:bg-rose-50 rounded-xl p-4 cursor-pointer transition space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold bg-rose-600 text-white px-2 py-0.5 rounded">
                      {h.hotspotId}
                    </span>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                        h.priority === "HIGH"
                          ? "bg-rose-600 text-white"
                          : h.priority === "MEDIUM"
                            ? "bg-amber-100 text-amber-900"
                            : "bg-slate-200 text-slate-800"
                      }`}
                    >
                      {h.priority || "MEDIUM"} PRIORITY ({h.priorityScore ?? 0}/100)
                    </span>
                    {h.intervalStats?.frequencyTrend === "ACCELERATING" && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">
                        Shortening Intervals ({h.intervalStats.latestIntervalDays}d)
                      </span>
                    )}
                    <span className="font-bold text-slate-900">
                      {h.category} — {h.location}
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-rose-800">
                    {h.distinctIncidentCount} Distinct Incidents ({h.reportCount} reports) · Click for Details →
                  </span>
                </div>
                <p className="text-xs text-slate-700">
                  <strong>Suspected Cause (Hypothesis):</strong> {h.possibleRootCause}
                </p>
                {h.priorityReasons?.length > 0 && (
                  <p className="text-[11px] text-slate-600">
                    <strong>Priority Basis:</strong> {h.priorityReasons.join(" ")}
                  </p>
                )}
                <p className="text-[11px] text-slate-500">{h.uncertaintyNote}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Cross-Category Root-Cause Correlations */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <h3 className="font-bold text-slate-900">
          Cross-Category Root-Cause Correlations ({correlations.length})
        </h3>
        {correlations.length === 0 ? (
          <p className="text-xs text-slate-500">
            No cross-category co-located incident sequences detected within 45 days.
          </p>
        ) : (
          <div className="space-y-2">
            {correlations.map((cor) => (
              <div key={cor.correlationId} className="bg-purple-50 border border-purple-200 rounded-lg p-3 text-xs space-y-1">
                <p className="font-bold text-purple-950">
                  {cor.correlationId} · {cor.location} ({cor.daysBetween} day(s) apart)
                </p>
                <p className="text-purple-900">{cor.hypothesis}</p>
                <p className="text-slate-600">
                  Supporting Cases: {cor.primaryIncident.cases.join(", ")} → {cor.secondaryIncident.cases.join(", ")}
                </p>
                <p className="text-[11px] text-purple-700 italic">{cor.uncertaintyNote}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Preventive Inspections Panel */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-slate-900">
            Preventive Inspection Recommendations ({(data?.inspections || []).length})
          </h3>
          <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800">
              Overdue: {inspPerf.overdueCount ?? 0}
            </span>
            <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
              Completed: {inspPerf.completed ?? 0}
            </span>
            <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800">
              Recurred Post-Inspection: {inspPerf.recurrenceAfterCompletedCount ?? 0}
            </span>
          </div>
        </div>
        {(data?.inspections || []).length === 0 ? (
          <p className="text-xs text-slate-500">No preventive inspections generated yet.</p>
        ) : (
          <div className="space-y-3">
            {data.inspections.map((ins) => (
              <div key={ins._id} className="border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold text-sm text-slate-900">
                    {ins.hotspotId || "HOTSPOT"} · {ins.departmentName} · {ins.location}
                  </p>
                  <div className="flex items-center gap-2">
                    {ins.isOverdue && (
                      <span className="px-2 py-0.5 rounded-full font-bold bg-rose-600 text-white">
                        OVERDUE
                      </span>
                    )}
                    {ins.recurrenceAfterInspectionCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full font-bold bg-amber-100 text-amber-900">
                        {ins.recurrenceAfterInspectionCount} Recurrence(s) Post-Inspection
                      </span>
                    )}
                    <span className="px-2.5 py-0.5 rounded-full font-bold bg-slate-100 text-slate-800">
                      {ins.status}
                    </span>
                  </div>
                </div>
                <p className="text-slate-700"><strong>Suspected Cause:</strong> {ins.possibleRootCause}</p>
                <p className="text-slate-700"><strong>Recommended Action:</strong> {ins.proposedAction}</p>
                <p className="text-slate-500">
                  Supporting Case IDs: {(ins.citedCaseIds || []).join(", ")}
                  {ins.scheduledFor && ` · Scheduled: ${new Date(ins.scheduledFor).toLocaleDateString()}`}
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {ins.status === "PROPOSED" && (
                    <>
                      <button
                        onClick={() => handleInspectionDecision(ins._id, "APPROVED")}
                        disabled={busy}
                        className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg font-semibold"
                      >
                        Accept / Approve
                      </button>
                      <button
                        onClick={() => handleInspectionDecision(ins._id, "REJECTED")}
                        disabled={busy}
                        className="px-3 py-1.5 bg-rose-600 text-white rounded-lg font-semibold"
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {["PROPOSED", "APPROVED"].includes(ins.status) && (
                    <>
                      <input
                        type="date"
                        value={scheduleDates[ins._id] || ""}
                        onChange={(e) =>
                          setScheduleDates((prev) => ({ ...prev, [ins._id]: e.target.value }))
                        }
                        className="border border-slate-300 rounded px-2 py-1"
                      />
                      <button
                        onClick={() => handleInspectionDecision(ins._id, "SCHEDULED")}
                        disabled={busy}
                        className="px-3 py-1.5 bg-blue-600 text-white rounded-lg font-semibold"
                      >
                        Schedule Inspection
                      </button>
                    </>
                  )}
                  {["APPROVED", "SCHEDULED"].includes(ins.status) && (
                    <button
                      onClick={() => handleInspectionDecision(ins._id, "COMPLETED")}
                      disabled={busy}
                      className="px-3 py-1.5 bg-slate-900 text-white rounded-lg font-semibold"
                    >
                      Mark Completed
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Hotspot Details Modal */}
      {selectedHotspot && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-4">
            <div className="flex justify-between items-start gap-4">
              <div>
                <p className="font-mono text-xs font-bold text-rose-600">{selectedHotspot.hotspotId}</p>
                <h3 className="text-lg font-bold text-slate-900">
                  {selectedHotspot.category} — {selectedHotspot.location}
                </h3>
                <p className="text-xs text-slate-500">
                  {selectedHotspot.distinctIncidentCount} distinct incidents · Department: {selectedHotspot.departmentName}
                </p>
              </div>
              <button
                onClick={() => setSelectedHotspot(null)}
                className="text-slate-500 hover:text-slate-900 font-bold text-lg"
              >
                ✕
              </button>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs space-y-1">
              <p className="font-bold text-amber-950">Possible Root Causes (Hypotheses Only)</p>
              {(selectedHotspot.possibleRootCauses || []).map((c, idx) => (
                <p key={idx} className="text-amber-900">• {c}</p>
              ))}
              <p className="text-amber-800 pt-1 italic">{selectedHotspot.uncertaintyNote}</p>
            </div>

            {selectedHotspot.priorityReasons?.length > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1">
                <p className="font-bold text-slate-800">
                  Priority: {selectedHotspot.priority} ({selectedHotspot.priorityScore}/100) ·
                  Intervals: {(selectedHotspot.intervalStats?.intervalsDays || []).join("d, ") || "—"}
                  {selectedHotspot.intervalStats?.intervalsDays?.length ? "d" : ""} ({selectedHotspot.intervalStats?.frequencyTrend})
                </p>
                {selectedHotspot.priorityReasons.map((r, i) => (
                  <p key={i} className="text-slate-600">• {r}</p>
                ))}
              </div>
            )}

            {selectedHotspot.repairRecords?.length > 0 && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-xs space-y-1">
                <p className="font-bold text-emerald-950">Repair Effectiveness History</p>
                {selectedHotspot.repairRecords.map((rr, i) => (
                  <p key={i} className="text-emerald-900">
                    • {rr.incidentId} repaired {new Date(rr.repairedAt).toLocaleDateString()} — <strong>{rr.outcome}</strong>: {rr.interpretation}
                  </p>
                ))}
              </div>
            )}

            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase text-slate-500">
                Chronological Incident Timeline
              </h4>
              {(selectedHotspot.incidents || []).map((inc) => (
                <div key={inc.incidentId} className="border-l-2 border-rose-500 pl-3 py-1 text-xs space-y-1">
                  <p className="font-bold text-slate-900">
                    {inc.incidentId} · {new Date(inc.firstReportedAt).toLocaleDateString()} ·{" "}
                    {inc.repaired
                      ? `Repaired (${inc.repairedAt ? new Date(inc.repairedAt).toLocaleDateString() : "Resolved"})`
                      : "Open / Unrepaired"}
                  </p>
                  {inc.grievances.map((g) => (
                    <p key={g.referenceNumber} className="text-slate-600">
                      • <strong>{g.referenceNumber}</strong> ({g.status}): {g.description}
                    </p>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
