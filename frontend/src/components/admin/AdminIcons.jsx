export function Icon({ d, className = "w-5 h-5", strokeWidth = 1.75 }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {Array.isArray(d) ? (
        d.map((path, i) => <path key={i} d={path} />)
      ) : (
        <path d={d} />
      )}
    </svg>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const Icons = {
  dashboard: (p) => (
    <Icon
      {...p}
      d={[
        "M3 3h7v7H3z",
        "M14 3h7v7h-7z",
        "M14 14h7v7h-7z",
        "M3 14h7v7H3z",
      ]}
    />
  ),
  fileText: (p) => (
    <Icon
      {...p}
      d={[
        "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z",
        "M14 2v6h6",
        "M16 13H8",
        "M16 17H8",
        "M10 9H8",
      ]}
    />
  ),
  clock: (p) => (
    <Icon {...p} d={["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M12 6v6l4 2"]} />
  ),
  eye: (p) => (
    <Icon
      {...p}
      d={[
        "M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z",
        "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
      ]}
    />
  ),
  checkCircle: (p) => (
    <Icon
      {...p}
      d={["M22 11.08V12a10 10 0 1 1-5.93-9.14", "M22 4L12 14.01l-3-3"]}
    />
  ),
  alertTriangle: (p) => (
    <Icon
      {...p}
      d={[
        "M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z",
        "M12 9v4",
        "M12 17h.01",
      ]}
    />
  ),
  xCircle: (p) => (
    <Icon
      {...p}
      d={[
        "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z",
        "M15 9l-6 6",
        "M9 9l6 6",
      ]}
    />
  ),
  users: (p) => (
    <Icon
      {...p}
      d={[
        "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2",
        "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
        "M23 21v-2a4 4 0 0 0-3-3.87",
        "M16 3.13a4 4 0 0 1 0 7.75",
      ]}
    />
  ),
  building: (p) => (
    <Icon
      {...p}
      d={[
        "M3 21h18",
        "M5 21V7l7-4 7 4v14",
        "M9 9h1",
        "M14 9h1",
        "M9 13h1",
        "M14 13h1",
        "M9 17h6",
      ]}
    />
  ),
  barChart: (p) => (
    <Icon {...p} d={["M12 20V10", "M18 20V4", "M6 20v-4"]} />
  ),
  logout: (p) => (
    <Icon
      {...p}
      d={[
        "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4",
        "M16 17l5-5-5-5",
        "M21 12H9",
      ]}
    />
  ),
  menu: (p) => (
    <Icon {...p} d={["M3 12h18", "M3 6h18", "M3 18h18"]} />
  ),
  chevronLeft: (p) => <Icon {...p} d="M15 18l-6-6 6-6" />,
  chevronRight: (p) => <Icon {...p} d="M9 18l6-6-6-6" />,
  arrowLeft: (p) => <Icon {...p} d={["M19 12H5", "M12 19l-7-7 7-7"]} />,
  search: (p) => (
    <Icon
      {...p}
      d={["M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z", "M21 21l-4.35-4.35"]}
    />
  ),
  shield: (p) => (
    <Icon {...p} d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
  ),
  plus: (p) => <Icon {...p} d={["M12 5v14", "M5 12h14"]} />,
  refresh: (p) => (
    <Icon
      {...p}
      d={[
        "M23 4v6h-6",
        "M1 20v-6h6",
        "M3.51 9a9 9 0 0 1 14.85-3.36L23 10",
        "M1 14l4.64 4.36A9 9 0 0 0 20.49 15",
      ]}
    />
  ),
  mapPin: (p) => (
    <Icon
      {...p}
      d={[
        "M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z",
        "M12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
      ]}
    />
  ),
  sparkles: (p) => (
    <Icon
      {...p}
      d="M12 3l1.9 5.8L20 10.7l-6.1 1.9L12 18.5l-1.9-5.9L4 10.7l6.1-1.9L12 3z"
    />
  ),
  bookOpen: (p) => (
    <Icon
      {...p}
      d={[
        "M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z",
        "M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z",
      ]}
    />
  ),
  flag: (p) => (
    <Icon
      {...p}
      d={["M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z", "M4 22v-7"]}
    />
  ),
  x: (p) => <Icon {...p} d={["M18 6L6 18", "M6 6l12 12"]} />,
  filter: (p) => <Icon {...p} d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z" />,
  userCheck: (p) => (
    <Icon
      {...p}
      d={[
        "M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2",
        "M8.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
        "M17 11l2 2 4-4",
      ]}
    />
  ),
  bell: (p) => (
    <Icon
      {...p}
      d={[
        "M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9",
        "M13.73 21a2 2 0 0 1-3.46 0",
      ]}
    />
  ),
  check: (p) => <Icon {...p} d="M20 6L9 17l-5-5" />,
};
