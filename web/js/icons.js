// Alle iconen, getekend op een raster van 24 bij 24 met dezelfde lijndikte.
const DRAW = {
  home: '<path d="M4 11l8-7 8 7v8a1 1 0 01-1 1H5a1 1 0 01-1-1z"/><path d="M10 20v-6h4v6"/>',
  pulse: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
  apps: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  disk: '<rect x="3" y="6" width="18" height="12" rx="3"/><path d="M7 14h.01M11 14h.01"/>',
  folder: '<path d="M3 7a2 2 0 012-2h4l2 3h8a2 2 0 012 2v7a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v5h4"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.5 2.7-5.5 6-5.5s6 2 6 5.5M16 5a3.5 3.5 0 010 7M18 15c2 .7 3 2.4 3 5"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c0-3.8 3.2-6 7.5-6s7.5 2.2 7.5 6"/>',
  terminal: '<path d="M5 7l5 5-5 5M13 17h6"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
  power: '<path d="M12 3v8M6.7 6.7a7.5 7.5 0 1010.6 0"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
  check: '<path d="M5 13l4 4L19 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  moon: '<path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M19 5l-1.4 1.4M6.4 17.6L5 19"/>',
  dots: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
  restart: '<path d="M4 12a8 8 0 108-8 8 8 0 00-6 3M6 3v4h4"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  play: '<path d="M7 5l12 7-12 7z"/>',
  edit: '<path d="M4 20l4-1 11-11-3-3L5 16z"/>',
  trash: '<path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"/>',
  log: '<path d="M5 7h14M5 12h14M5 17h9"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 16v-4.5M12 8h.01"/>',
  download: '<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14"/>',
  update: '<path d="M12 19V6M6.5 11.5L12 6l5.5 5.5"/>',
  shield: '<path d="M12 3l7 3v5.5c0 4.5-3 7.7-7 9.5-4-1.8-7-5-7-9.5V6z"/><path d="M9 12l2.2 2.2L15 10.5"/>',
  bell: '<path d="M6.5 10a5.5 5.5 0 0111 0c0 5 2 6.5 2 6.5h-15s2-1.5 2-6.5M10 20a2.2 2.2 0 004 0"/>',
  key: '<circle cx="8.5" cy="15.5" r="4"/><path d="M11.5 12.5L19 5M15.5 8.5l2.5 2.5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M5 16H4V6a2 2 0 012-2h10v1"/>',
  cut: '<circle cx="6.5" cy="6.5" r="2.5"/><circle cx="6.5" cy="17.5" r="2.5"/><path d="M8.5 8L20 18M8.5 16L20 6"/>',
  image: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M4 16l4.5-4.5L13 16l2.5-2.5 4.5 4M15.5 9h.01"/>',
  tag: '<path d="M4 4h8l8 8-8 8-8-8z"/><path d="M8.5 8.5h.01"/>',
  drop: '<path d="M12 3.5c3.5 4 6 6.9 6 10a6 6 0 01-12 0c0-3.1 2.5-6 6-10z"/>',
};
export function icon(name, extra = "") {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [key, value] of Object.entries({ viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 1.7, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", width: 17, height: 17 })) svg.setAttribute(key, value);
  if (extra) svg.setAttribute("class", extra);
  svg.innerHTML = DRAW[name];
  return svg;
}
