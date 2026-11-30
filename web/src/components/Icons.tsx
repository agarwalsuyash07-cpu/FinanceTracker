const base = {
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export const InboxIcon = () => (
  <svg {...base}>
    <path d="M4 13h4l1.5 3h5l1.5-3h4" />
    <path d="M5.5 5h13L20 13v6H4v-6z" />
  </svg>
);
export const PlusIcon = () => (
  <svg {...base}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);
export const ListIcon = () => (
  <svg {...base}>
    <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />
  </svg>
);
export const GaugeIcon = () => (
  <svg {...base}>
    <path d="M4 17a8 8 0 1 1 16 0" />
    <path d="M12 17l4.2-5" />
    <path d="M4 17h16" />
  </svg>
);
export const PeopleIcon = () => (
  <svg {...base}>
    <circle cx="9" cy="8" r="3.25" />
    <path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
    <path d="M15.5 5.2a3.25 3.25 0 0 1 0 5.6M17.5 14.4c1.6.6 2.7 2.2 3 4.6" />
  </svg>
);
export const BackspaceIcon = () => (
  <svg {...base}>
    <path d="M9 5h11v14H9l-6-7z" />
    <path d="M12.5 9.5l5 5M17.5 9.5l-5 5" />
  </svg>
);
export const ChevronLeft = () => (
  <svg {...base}>
    <path d="M15 6l-6 6 6 6" />
  </svg>
);
export const ChevronRight = () => (
  <svg {...base}>
    <path d="M9 6l6 6-6 6" />
  </svg>
);
