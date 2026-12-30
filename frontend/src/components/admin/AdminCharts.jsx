import { formatStatus } from "./formatters";

const BAR_COLORS = [
  "#1e3a8a",
  "#0f766e",
  "#b45309",
  "#4f46e5",
  "#be123c",
  "#475569",
];

const STATUS_COLOR_MAP = {
  SUBMITTED: "#64748b",
  HUMAN_REVIEW: "#d97706",
  PENDING: "#f59e0b",
  UNDER_REVIEW: "#2563eb",
  IN_PROGRESS: "#4f46e5",
  ESCALATED: "#e11d48",
  RESOLVED: "#059669",
  REJECTED: "#52525b",
};

export function HorizontalBarChart({ data = [], labelKey = "label", valueKey = "count", emptyText = "No data available yet." }) {
  if (!data.length) {
    return <p className="text-sm text-slate-400 py-8 text-center">{emptyText}</p>;
  }

  const max = Math.max(...data.map((d) => d[valueKey] || 0), 1);

  return (
    <div className="space-y-3.5">
      {data.map((item, idx) => {
        const value = item[valueKey] || 0;
        const pct = Math.max((value / max) * 100, value > 0 ? 4 : 0);
        const rawLabel = item[labelKey] || "Unknown";
        const displayLabel = labelKey === "category" ? formatStatus(rawLabel) : rawLabel;

        return (
          <div key={`${rawLabel}-${idx}`} className="space-y-1">
            <div className="flex items-center justify-between text-xs gap-3">
              <span className="font-medium text-slate-700 truncate">{displayLabel}</span>
              <span className="font-semibold text-slate-900 tabular-nums shrink-0">{value}</span>
            </div>
            <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${pct}%`,
                  backgroundColor: BAR_COLORS[idx % BAR_COLORS.length],
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function DonutChart({ data = [], labelKey = "status", valueKey = "count", emptyText = "No data available yet." }) {
  const total = data.reduce((sum, item) => sum + (item[valueKey] || 0), 0);

  if (!data.length || total === 0) {
    return <p className="text-sm text-slate-400 py-10 text-center">{emptyText}</p>;
  }

  const size = 160;
  const stroke = 24;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  const segments = data.reduce(
    (acc, item, idx) => {
      const value = item[valueKey] || 0;
      const ratio = value / total;
      const dash = ratio * circumference;
      const color =
        STATUS_COLOR_MAP[item[labelKey]] || BAR_COLORS[idx % BAR_COLORS.length];
      acc.items.push({
        label: item[labelKey],
        value,
        dash,
        offset: -acc.cumulative,
        color,
        pct: Math.round(ratio * 100),
      });
      acc.cumulative += dash;
      return acc;
    },
    { items: [], cumulative: 0 }
  ).items;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg viewBox={`0 0 ${size} ${size}`} className="-rotate-90 w-full h-full">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#f1f5f9"
            strokeWidth={stroke}
          />
          {segments.map((seg, idx) => (
            <circle
              key={`${seg.label}-${idx}`}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth={stroke}
              strokeDasharray={`${seg.dash} ${circumference - seg.dash}`}
              strokeDashoffset={seg.offset}
            >
              <title>{`${formatStatus(seg.label)}: ${seg.value} (${seg.pct}%)`}</title>
            </circle>
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="text-2xl font-bold text-slate-900 tabular-nums">{total}</span>
          <span className="text-[11px] font-medium text-slate-500">Total</span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2">
        {segments.map((seg, idx) => (
          <div key={`${seg.label}-${idx}`} className="flex items-center justify-between text-xs gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: seg.color }}
              />
              <span className="text-slate-700 font-medium truncate">
                {formatStatus(seg.label)}
              </span>
            </div>
            <span className="text-slate-900 font-semibold tabular-nums shrink-0">
              {seg.value} <span className="text-slate-400 font-normal">({seg.pct}%)</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function MonthlyBarChart({
  data = [],
  secondaryData = null,
  primaryLabel = "Submitted",
  secondaryLabel = "Resolved",
  emptyText = "No submissions recorded in this period.",
}) {
  if (!data.length) {
    return <p className="text-sm text-slate-400 py-10 text-center">{emptyText}</p>;
  }

  const secondaryMap = secondaryData
    ? new Map(secondaryData.map((d) => [d.month, d.count]))
    : null;

  const maxVal = Math.max(
    ...data.map((d) => Math.max(d.count || 0, secondaryMap?.get(d.month) || 0)),
    1
  );

  return (
    <div>
      {secondaryData && (
        <div className="flex items-center gap-4 mb-4 text-xs">
          <span className="flex items-center gap-1.5 text-slate-600">
            <span className="w-2.5 h-2.5 rounded-sm bg-blue-900 inline-block" />
            {primaryLabel}
          </span>
          <span className="flex items-center gap-1.5 text-slate-600">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" />
            {secondaryLabel}
          </span>
        </div>
      )}

      <div className="flex items-end gap-2 sm:gap-3 h-48 pt-6 pb-1 px-1 border-b border-slate-200">
        {data.map((item) => {
          const primaryCount = item.count || 0;
          const secondaryCount = secondaryMap ? secondaryMap.get(item.month) || 0 : 0;
          const primaryPct = primaryCount > 0 ? Math.max((primaryCount / maxVal) * 100, 6) : 0;
          const secondaryPct = secondaryCount > 0 ? Math.max((secondaryCount / maxVal) * 100, 6) : 0;

          return (
            <div key={item.month} className="flex-1 flex flex-col items-center h-full justify-end min-w-0">
              <div className="w-full flex items-end justify-center gap-1 h-full">
                <div className="relative flex-1 max-w-[28px] flex flex-col items-center justify-end h-full group">
                  {primaryCount > 0 && (
                    <span className="text-[10px] font-semibold text-slate-600 mb-1 tabular-nums">
                      {primaryCount}
                    </span>
                  )}
                  <div
                    className="w-full rounded-t-md bg-blue-900 hover:bg-blue-700 transition-all"
                    style={{ height: `${primaryPct}%` }}
                    title={`${item.label} (${primaryLabel}): ${primaryCount}`}
                  />
                </div>
                {secondaryMap && (
                  <div className="relative flex-1 max-w-[28px] flex flex-col items-center justify-end h-full">
                    {secondaryCount > 0 && (
                      <span className="text-[10px] font-semibold text-emerald-700 mb-1 tabular-nums">
                        {secondaryCount}
                      </span>
                    )}
                    <div
                      className="w-full rounded-t-md bg-emerald-600 hover:bg-emerald-500 transition-all"
                      style={{ height: `${secondaryPct}%` }}
                      title={`${item.label} (${secondaryLabel}): ${secondaryCount}`}
                    />
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex gap-2 sm:gap-3 pt-2 px-1">
        {data.map((item) => (
          <div
            key={`${item.month}-label`}
            className="flex-1 text-center text-[10px] sm:text-[11px] text-slate-500 font-medium truncate"
            title={item.label}
          >
            {item.label.split(" ")[0]}
          </div>
        ))}
      </div>
    </div>
  );
}
