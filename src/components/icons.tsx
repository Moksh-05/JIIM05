/*
  JIIM icon set.
  Drawn for this app, not borrowed: one 24x24 grid, 1.8 stroke, round caps and joins,
  2px corner radius, and a shared geometry of bars, plates and sleeves.
  Navigation icons ship in two weights: outline when resting, solid when active.
*/
import type { ReactNode } from 'react';


/** Bar with a plate each end: the app's core shape, reused across the set. */
const outline: Record<string, ReactNode> = {
  // --- navigation (outline weight) ---
  dash: <><path d="M4 19.2V11M9.33 19.2V5M14.67 19.2v-5.6M20 19.2V8.2" /></>,
  train: <><rect x="9.6" y="7.4" width="4.8" height="9.2" rx="1.6" /><path d="M14.4 12h-4.8" /><rect x="5.1" y="9.2" width="3.4" height="5.6" rx="1.3" /><rect x="15.5" y="9.2" width="3.4" height="5.6" rx="1.3" /><path d="M2.8 10.6v2.8M21.2 10.6v2.8" /></>,
  coach: <><path d="M4.4 10.2c0-2.7 2.2-4.9 4.9-4.9h5.4c2.7 0 4.9 2.2 4.9 4.9v2.2c0 2.7-2.2 4.9-4.9 4.9h-4l-4.1 3v-3.6a4.9 4.9 0 0 1-2.2-4.1z" /><path d="M8.8 11.4h6.4" /></>,
  cali: <><path d="M3.4 5.6h17.2M6.3 5.6v3.1M17.7 5.6v3.1" /><circle cx="12" cy="10.9" r="1.9" /><path d="M12 12.8v4.1M12 16.9l-2.6 3.3M12 16.9l2.6 3.3M9.6 14.4h4.8" /></>,
  friends: <><circle cx="9" cy="8.4" r="3" /><path d="M3.6 19.6c.5-3.4 2.7-5.3 5.4-5.3s4.9 1.9 5.4 5.3" /><circle cx="16.5" cy="9.4" r="2.3" /><path d="M15.8 14.7c2.1.4 3.8 1.9 4.4 4.9" /></>,
  profile: <><circle cx="12" cy="8.1" r="3.3" /><path d="M4.9 20.1c.6-3.9 3.4-6.1 7.1-6.1s6.5 2.2 7.1 6.1" /></>,

  // --- actions & objects ---
  plus: <><path d="M12 5.4v13.2M5.4 12h13.2" /></>,
  check: <><path d="M4.8 12.6 9.6 17.4 19.2 7" /></>,
  close: <><path d="M6.2 6.2 17.8 17.8M17.8 6.2 6.2 17.8" /></>,
  back: <><path d="M14.6 5.4 8 12l6.6 6.6" /></>,
  chev: <><path d="M9.4 5.4 16 12l-6.6 6.6" /></>,
  down: <><path d="M12 5.2v13.6M6.4 13.2 12 18.8l5.6-5.6" /></>,
  up: <><path d="M12 18.8V5.2M6.4 10.8 12 5.2l5.6 5.6" /></>,
  more: <><circle cx="5.4" cy="12" r="1.5" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" /><circle cx="18.6" cy="12" r="1.5" fill="currentColor" stroke="none" /></>,
  search: <><rect x="4.2" y="4.2" width="12.4" height="12.4" rx="4.4" /><path d="M16.4 16.4 20 20" /></>,
  trash: <><path d="M4.6 7.1h14.8M9.7 7.1V4.9h4.6v2.2M7.2 7.1l.9 12a1.6 1.6 0 0 0 1.6 1.5h4.6a1.6 1.6 0 0 0 1.6-1.5l.9-12" /></>,
  edit: <><path d="M14.6 5.3 18.7 9.4M4.5 19.5l.9-4 9.2-9.2a1.7 1.7 0 0 1 2.4 0l1.7 1.7a1.7 1.7 0 0 1 0 2.4L9.5 19.6z" /></>,
  camera: <><rect x="3.3" y="7.2" width="17.4" height="12.6" rx="3" /><path d="M8.6 7.2 10 4.6h4l1.4 2.6" /><circle cx="12" cy="13.5" r="3.4" /></>,
  settings: <><path d="M4.4 8.2h5.2M14.2 8.2h5.4M4.4 15.8h5.4M14.4 15.8h5.2" /><circle cx="11.9" cy="8.2" r="2.3" /><circle cx="12.1" cy="15.8" r="2.3" /></>,
  history: <><path d="M4.3 11.3a7.8 7.8 0 1 1 1.6 5.6" /><path d="M3.3 20.3l.2-4.5 4.4.5" /><path d="M12 7.9v4.4l3 1.8" /></>,
  timer: <><circle cx="12" cy="13.4" r="7.3" /><path d="M12 9.6v3.8h3.2M9.5 3.4h5" /></>,
  calendar: <><rect x="3.6" y="5.6" width="16.8" height="14.8" rx="3" /><path d="M3.6 10.1h16.8" /><path d="M8.2 3.4v3.6M15.8 3.4v3.6" /></>,
  flame: <><path d="M12 3.6c3.1 3 4.7 5.4 4.7 7.3 0 1.2-.5 2.2-1.4 3 .2-1.6-.4-3-1.7-4.2.2 2.6-.8 4.3-2.9 5.3.5-1.5.3-2.9-.7-4.2-1.2 1.3-1.8 2.8-1.8 4.4 0 2.9 2.2 5.2 5.3 5.2s5.4-2.3 5.4-5.4" /></>,
  target: <><circle cx="12" cy="12" r="7.6" /><circle cx="12" cy="12" r="3.3" /><path d="M12 1.8v2.6M12 19.6v2.6M1.8 12h2.6M19.6 12h2.6" /></>,
  scale: <><rect x="3.4" y="4.6" width="17.2" height="14.8" rx="3.2" /><path d="M8.4 9.6h7.2" /><path d="M12 15.3V12l2.4-1.6" /></>,
  send: <><path d="M4.6 12h13.8M12.4 6 18.4 12l-6 6" /></>,
  sync: <><path d="M4.4 12a7.6 7.6 0 0 1 12.9-5.5l2.3 2.2" /><path d="M19.6 4.3v4.4h-4.4" /><path d="M19.6 12a7.6 7.6 0 0 1-12.9 5.5l-2.3-2.2" /><path d="M4.4 19.7v-4.4h4.4" /></>,
  update: <><path d="M12 3.8v10.4M8 10.4l4 3.8 4-3.8" /><path d="M4.4 16.4v2.2a1.6 1.6 0 0 0 1.6 1.6h12a1.6 1.6 0 0 0 1.6-1.6v-2.2" /></>,
  spark: <><path d="M12 3.4 13.6 9 19.2 10.6 13.6 12.2 12 17.8 10.4 12.2 4.8 10.6 10.4 9z" /><path d="M18.4 16.2l.7 2.3 2.3.7-2.3.7-.7 2.3-.7-2.3-2.3-.7 2.3-.7z" /></>,
  list: <><path d="M9 6.4h11M9 12h11M9 17.6h11M4.4 6.4h.02M4.4 12h.02M4.4 17.6h.02" /></>,
  link: <><path d="M9.6 14.4 14.4 9.6" /><path d="M10.6 6.8 12 5.4a4 4 0 0 1 5.7 5.7l-1.4 1.4M8.1 11.5l-1.4 1.4a4 4 0 0 0 5.7 5.7l1.4-1.4" /></>,
  info: <><circle cx="12" cy="12" r="8.2" /><path d="M12 11.2v5M12 8.2h.02" /></>,
  medal: <><circle cx="12" cy="15" r="5.2" /><path d="M8.4 10.4 5.6 3.6h12.8l-2.8 6.8" /><path d="M12 13.1l.8 1.7 1.8.3-1.3 1.3.3 1.8-1.6-.9-1.6.9.3-1.8-1.3-1.3 1.8-.3z" /></>,
  bar: <><rect x="8.8" y="7" width="6.4" height="10" rx="2" /><path d="M4.6 9.6v4.8M19.4 9.6v4.8M8.8 12H4.6M19.4 12h-4.2" /></>,
};

/** Solid weights for the five navigation icons. */
const solid: Record<string, ReactNode> = {
  dash: <><rect x="2.9" y="10.2" width="3.4" height="9.8" rx="1.5" /><rect x="8.2" y="4" width="3.4" height="16" rx="1.5" /><rect x="13.5" y="12.6" width="3.4" height="7.4" rx="1.5" /><rect x="18.8" y="7.2" width="3.4" height="12.8" rx="1.5" /></>,
  train: <><rect x="9.2" y="6.8" width="5.6" height="10.4" rx="1.8" /><rect x="4.6" y="8.8" width="4" height="6.4" rx="1.6" /><rect x="15.4" y="8.8" width="4" height="6.4" rx="1.6" /><rect x="2" y="10.3" width="1.9" height="3.4" rx="0.9" /><rect x="20.1" y="10.3" width="1.9" height="3.4" rx="0.9" /></>,
  coach: <><path d="M9.3 4.6h5.4a5.6 5.6 0 0 1 5.6 5.6v2.2a5.6 5.6 0 0 1-5.6 5.6h-3.8l-4.6 3.4a.6.6 0 0 1-1-.5v-3.6a5.6 5.6 0 0 1-2.2-4.5v-2.6a5.6 5.6 0 0 1 5.6-5.6z" /></>,
  cali: <><rect x="2.6" y="4.5" width="18.8" height="2.2" rx="1.1" /><rect x="5.3" y="6.3" width="2" height="3.4" rx="1" /><rect x="16.7" y="6.3" width="2" height="3.4" rx="1" /><circle cx="12" cy="11.2" r="2.4" /><path d="M11 13.6h2l.1 2.9 2.4 3.2a1.1 1.1 0 0 1-1.7 1.4L12 18.6l-1.8 2.5a1.1 1.1 0 0 1-1.7-1.4l2.4-3.2z" /></>,
  friends: <><circle cx="9" cy="8.2" r="3.4" /><path d="M9 13.2c3.2 0 5.5 2.1 6 5.6a.8.8 0 0 1-.8.9H3.8a.8.8 0 0 1-.8-.9c.5-3.5 2.8-5.6 6-5.6z" /><circle cx="16.8" cy="9.2" r="2.5" /><path d="M16.2 14.1c2.4.4 4.1 2 4.6 4.7a.7.7 0 0 1-.7.9h-3.6" /></>,
  profile: <><circle cx="12" cy="7.9" r="3.9" /><path d="M12 13.3c4.1 0 7 2.6 7.6 6.5a.9.9 0 0 1-.9 1H5.3a.9.9 0 0 1-.9-1c.6-3.9 3.5-6.5 7.6-6.5z" /></>,
};

export function Icon({ name, size = 24, solid: isSolid = false }: { name: string; size?: number; solid?: boolean }) {
  const body = (isSolid && solid[name]) || outline[name] || outline.info;
  const filled = isSolid && !!solid[name];
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={filled ? 'currentColor' : 'none'}
      stroke={filled ? 'none' : 'currentColor'}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      {body}
    </svg>
  );
}

export const ICON_NAMES = Object.keys(outline);
