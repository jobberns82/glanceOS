// Hulpmiddelen voor elke pagina: elementen, de server, knoppen, vensters en verversen.
import { icon } from "./icons.js";
export { icon };

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (key === "class") el.className = value;
    else if (["value", "checked", "disabled", "readOnly"].includes(key)) el[key] = value;
    else el.setAttribute(key, value === true ? "" : value);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== ""));
  return el;
}

const NS = "http://www.w3.org/2000/svg";
export function shape(tag, attrs = {}, ...children) {
  const el = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) if (value !== null) el.setAttribute(key, value);
  el.append(...children);
  return el;
}

// Het logo: een oog dat ook een meter is. Dezelfde tekening als logo.svg.
export function brand(tag = "span", props = {}) {
  const arc = { fill: "none", "stroke-width": 7 };
  return h(tag, { class: "brand", ...props }, shape("svg", { viewBox: "0 0 64 64", "aria-hidden": "true" },
    shape("path", { d: "M8 40a24 24 0 0 1 48 0", stroke: "currentColor", "stroke-opacity": .35, ...arc }),
    shape("path", { d: "M8 40a24 24 0 0 1 33.3-22.1", stroke: "var(--mark)", ...arc }),
    shape("circle", { cx: 32, cy: 42, r: 9, fill: "currentColor" })), h("span", {}, h("span", {}, "glance"), "OS"));
}

// --- Server ---

export class ApiError extends Error {
  constructor(message, data, status) { super(message); this.data = data; this.status = status; }
}
// Antwoordt de server? Een server die uit staat geeft vaak geen fout maar helemaal niets, vandaar de tijdslimiet.
export async function alive() {
  try { return (await fetch("/api/session", { cache: "no-store", signal: AbortSignal.timeout(6000) })).ok; } catch (e) { return false; }
}
// Bij een verbroken verbinding stoppen de wachtende opvragingen, zodat de pagina daarna meteen weer ververst.
let reading = new AbortController();
export function dropReads() { reading.abort(); reading = new AbortController(); }

export async function api(path, body) {
  let response;
  try {
    response = await fetch(path, body === undefined ? { signal: reading.signal } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch (e) {
    throw new ApiError("Geen verbinding met de server", {}, 0);
  }
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && path !== "/api/login") location.reload();
  if (!response.ok) throw new ApiError(data.error || "Er ging iets mis", data, response.status);
  return data;
}
// Voer een actie uit en toon een fout in gewone taal.
export async function attempt(work, done) {
  try { const result = await work(); if (done) toast(done); return result ?? true; }
  catch (error) { toast(error.message, "error"); return false; }
}

export function toast(message, kind = "") {
  const el = h("div", { class: `toast ${kind}` }, message);
  const box = document.getElementById("toasts");
  box.append(el);
  // Een venster ligt boven alles; de meldingen moeten er dus ook boven, anders zie je een fout niet.
  if (box.showPopover) { box.hidePopover(); box.showPopover(); }
  setTimeout(() => el.remove(), kind ? 7000 : 3000);
}

// --- Tekst en getallen ---

export const number = (value, digits = 0) => value.toLocaleString("nl-NL", { maximumFractionDigits: digits });
export const percent = (value) => `${number(value, value < 10 ? 1 : 0)}%`;
export const bytes = (n) => {
  const units = ["B", "kB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 999.5 && i < units.length - 1) { n /= 1000; i++; }
  return `${number(n, n < 10 && i ? 1 : 0)} ${units[i]}`;
};
// Netwerksnelheid: bytes per seconde in, getoond in bits per seconde.
export const bits = (n) => {
  const units = ["bit/s", "kbit/s", "Mbit/s", "Gbit/s"];
  let value = n * 8, i = 0;
  while (value >= 999.5 && i < units.length - 1) { value /= 1000; i++; }
  return `${number(value, i && value < 10 ? 1 : 0)} ${units[i]}`;
};
export const plural = (n, one, many) => `${number(n)} ${n === 1 ? one : many}`;
// Hoe lang geleden, zoals je het zou zeggen. seconds: tijdstip in seconden.
export function since(seconds) {
  const then = new Date(seconds * 1000), minutes = Math.floor((Date.now() - then) / 60000);
  if (minutes < 2) return "Zojuist";
  if (minutes < 60) return `${minutes} minuten geleden`;
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(then).setHours(0, 0, 0, 0)) / 86400000);
  if (days < 1) return `${Math.floor(minutes / 60)} uur geleden`;
  return days === 1 ? "Gisteren" : dayName(then);
}
export const dayName = (date) => date.toLocaleDateString("nl-NL", { day: "numeric", month: "long", ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
export const clock = (date) => date.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });
// Een keuze die alleen voor deze browser geldt.
export function remembered(key, fallback) {
  try { return localStorage.getItem(`glanceos-${key}`) || fallback; } catch (e) { return fallback; }
}
export function remember(key, value) {
  try { localStorage.setItem(`glanceos-${key}`, value); } catch (e) { /* geen opslag */ }
}

// --- Onderdelen ---

export const iconButton = (name, label, onclick, extra = {}) =>
  h("button", { type: "button", class: "bare", title: label, "aria-label": label, onclick, ...extra }, icon(name));
// Een knop met een trage actie toont "Bezig…" en is dan uitgeschakeld, zodat je niet twee keer klikt.
export function button(label, onclick, kind = "", { symbol, ...extra } = {}) {
  const face = [symbol ? icon(symbol) : null, label].filter(Boolean);
  const el = h("button", { type: "button", class: `btn ${kind}`, ...extra, onclick: async (event) => {
    if (el.disabled) return;
    el.style.minWidth = `${el.offsetWidth}px`;                    // zo blijft de rest op zijn plek
    el.disabled = true;
    const slow = setTimeout(() => { el.classList.add("busy"); el.replaceChildren("Bezig…"); }, 150);
    try { await onclick(event); }
    finally { clearTimeout(slow); el.disabled = false; el.style.minWidth = ""; el.classList.remove("busy"); el.replaceChildren(...face); }
  } }, face);
  return el;
}
export const panel = (title, ...content) => h("section", { class: "panel" }, title ? h("h2", {}, title) : null, content);
// Het vlak met de inhoud van een pagina; vult de rest van het scherm.
export const sheet = (...content) => h("div", { class: "panel fill" }, content);
// Een regel: icoon (naam of element), tekst met eventueel uitleg eronder, en rechts de knoppen of waarde.
export const text = (main, sub) => h("span", { class: "text" }, main, sub ? h("small", {}, sub) : null);
export const line = (symbol, main, ...controls) => h("div", { class: "line" }, typeof symbol === "string" ? icon(symbol) : symbol, main instanceof Node ? main : text(main), controls);
export const state = (kind, label) => h("span", { class: `state ${kind}` }, label);
export const facts = (rows, kind = "kv") => h("dl", { class: kind }, rows.filter(([, value]) => value !== null && value !== undefined && value !== "")
  .map(([name, value, full]) => h("div", {}, h("dt", {}, name), h("dd", { title: full || (typeof value === "string" ? value : null) }, value))));
// Schakelaar. Lukt de actie niet, dan springt hij terug.
export function toggle(label, on, work) {
  const el = h("button", { type: "button", class: "switch", role: "switch", "aria-label": label, "aria-checked": String(!!on), onclick: async () => {
    const next = el.getAttribute("aria-checked") !== "true";
    el.setAttribute("aria-checked", String(next));
    if (work && !await attempt(() => work(next))) el.setAttribute("aria-checked", String(!next));
  } });
  return el;
}
// Keuze uit een paar mogelijkheden naast elkaar: [waarde, label of icoon, naam].
export function segment(label, options, chosen, choose) {
  const box = h("div", { class: "seg", role: "group", "aria-label": label });
  const draw = (now) => box.replaceChildren(...options.map(([value, face, name]) => h("button", { type: "button", title: name, "aria-label": name, "aria-pressed": String(value === now), onclick: () => { draw(value); choose(value); } }, face)));
  draw(chosen);
  return box;
}
export const themeSwitch = () => segment("Weergave", [["auto", "Auto", "Volg het systeem"], ["licht", icon("sun"), "Licht"], ["donker", icon("moon"), "Donker"]], document.documentElement.dataset.keuze, window.setTheme);

// Regels met wat aandacht vraagt; de schil vult dit vak, elke pagina geeft het een plek onder de kop.
export const notices = h("div", { class: "panel notices" });
export const attention = { problems: null, update: null, offline: null };
let tools = () => [];
export const setTools = (make) => { tools = make; };
// De kop van elke pagina. trail: het pad na het huisje, [naam, adres]; standaard de titel zelf.
export function heading(title, { trail = [[title]] } = {}, ...actions) {
  const name = h("h1", {}, title);
  const all = document.createDocumentFragment();
  all.append(h("header", { class: "top" }, h("div", { class: "title" },
    h("nav", { class: "trail", "aria-label": "Pad" }, h("a", { href: "#/dashboard", title: "Dashboard", "aria-label": "Dashboard" }, icon("home")),
      trail.map(([label, href]) => [icon("next", "sep"), href ? h("a", { href }, label) : h("span", { class: "cut" }, label)])), name),
    actions, tools()), notices);
  all.name = name;
  return all;
}

// --- Vensters en menu's ---

// Minder beweging gewenst: dan geen verschuivingen, alleen overvloeien.
export const calm = matchMedia("(prefers-reduced-motion: reduce)");

// Een venster gaat meteen dicht en laat de pagina direct los; alleen het beeld vervaagt nog even.
export function dialog(title, content, actions = [], wide = false) {
  const close = () => el.close();
  const el = h("dialog", { class: wide ? "wide" : "", "aria-label": title, onclose: () => setTimeout(() => el.remove(), 250) },
    h("h2", {}, title), content, h("div", { class: "foot" }, actions.length ? actions : button("Sluiten", close)));
  document.body.append(el);
  el.showModal();
  return { el, close };
}
export function confirmDialog(title, message, label, work, kind = "danger") {
  const box = dialog(title, h("p", { class: "soft" }, message), [
    button("Annuleren", () => box.close()),
    button(label, async () => { if (await attempt(work)) box.close(); }, kind),
  ]);
}
// Klein formulier in een venster.
export function formDialog(title, fields, label, submit, { intro, kind = "primary" } = {}) {
  const inputs = {};
  const rows = fields.map((f) => {
    const input = inputs[f.name] = h("input", { type: f.type || "text", name: f.name, value: f.type === "checkbox" ? undefined : f.value || "", autocomplete: f.type === "password" ? "new-password" : "off" });
    return f.type === "checkbox" ? h("label", { class: "check" }, input, f.label) : h("label", { class: "field" }, f.label, input);
  });
  const send = async () => {
    const values = Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.type === "checkbox" ? i.checked : i.value]));
    if (await attempt(() => submit(values))) box.close();
  };
  const ok = button(label, send, kind);
  // Enter in een veld doet hetzelfde als de knop.
  const box = dialog(title, h("form", { onsubmit: (e) => { e.preventDefault(); ok.click(); } }, intro ? h("p", { class: "soft" }, intro) : null, rows, h("button", { type: "submit", hidden: true })),
    [button("Annuleren", () => box.close()), ok]);
  return box;
}

// items: [icoon, tekst, actie, klasse]. Pijltjes lopen door de regels, Escape sluit.
export function menu(anchor, items) {
  const keyboard = anchor instanceof Element && anchor.matches(":focus-visible");
  const el = h("div", { class: "menu", role: "menu" }, items.filter(Boolean).map(([name, label, run, kind]) =>
    h("button", { type: "button", role: "menuitem", class: kind || "", onclick: () => { close(); run(); } }, icon(name), label)));
  const step = (e) => {
    const all = [...el.children], at = all.indexOf(document.activeElement);
    e.preventDefault();
    all[(at + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length].focus();
  };
  // Dicht bij een klik ernaast, bij Escape en bij scrollen.
  const away = (e) => {
    if (e.type !== "keydown") { if (!el.contains(e.target)) close(); }
    else if (e.key === "Escape") { close(); if (keyboard) anchor.focus(); }
    else if (["ArrowDown", "ArrowUp"].includes(e.key)) step(e);
  };
  const close = () => {
    el.className = "menu gone";
    setTimeout(() => el.remove(), 130);
    for (const type of ["click", "keydown", "scroll"]) removeEventListener(type, away, true);
  };
  document.body.append(el);
  const rect = anchor.getBoundingClientRect(), below = rect.bottom + 6, room = innerHeight - el.offsetHeight - 8;
  // Onder de knop; past het daar niet, dan erboven. Onder een knop rechts uitgelijnd, bij rechtsklikken vanaf de muis.
  el.style.top = `${Math.max(8, below <= room ? below : rect.height ? rect.top - el.offsetHeight - 6 : room)}px`;
  el.style.left = `${Math.max(8, Math.min(rect.width ? rect.right - el.offsetWidth : rect.left, innerWidth - el.offsetWidth - 8))}px`;
  // Het menu groeit uit de knop waar het bij hoort.
  el.style.transformOrigin = `${rect.left + rect.width / 2 - el.offsetLeft}px ${rect.top + rect.height / 2 - el.offsetTop}px`;
  if (keyboard) el.firstElementChild.focus();
  addEventListener("keydown", away, true);
  // De klik die het menu opent mag het niet meteen weer sluiten, dus die twee pas daarna.
  setTimeout(() => { if (el.className === "menu") for (const type of ["click", "scroll"]) addEventListener(type, away, true); });
}

// Voortgang van een achtergrondtaak. Klaar zonder bijzonderheden hoeft niemand te lezen; bezig en mislukt wel.
export function jobNote(job, after) {
  if (!job || (job.status === "klaar" && !job.meldingen.length)) return null;
  const busy = job.status === "bezig";
  return h("div", { class: `note ${job.status === "mislukt" ? "error" : ""}` },
    `${job.titel}: ${busy ? "bezig…" : job.status === "mislukt" ? job.fout : "klaar"} `,
    h("button", { type: "button", class: "link", onclick: () => attempt(async () => {
      const { lines } = await api(`/api/jobs/output?key=${encodeURIComponent(job.key)}`);
      dialog(job.titel, h("pre", {}, lines.join("\n") || "Nog geen uitvoer"), [], true);
    }) }, "Uitvoer"), !busy && after ? [" ", h("button", { type: "button", class: "link", onclick: after }, "Sluiten")] : null,
    job.meldingen.map((m) => h("div", {}, m)));
}
// Hetzelfde voor iets dat nog geïnstalleerd moet worden.
export const installNote = (message, what) => h("div", { class: "note" }, `${message} `,
  h("button", { type: "button", class: "link", onclick: () => attempt(() => api("/api/install", { what }), "Installeren gestart") }, "Installeren"));

export function pickFolder(start, choose) {
  let path = start && start.startsWith("/") ? start : "/";
  const list = h("div", { class: "lines dense", style: "max-height:50vh;overflow:auto" });
  const where = h("div", { class: "soft mono" });
  const row = (symbol, label, next) => h("button", { type: "button", class: "line", onclick: () => load(next) }, icon(symbol), text(label));
  const load = async (next) => {
    try {
      const data = await api(`/api/files?path=${encodeURIComponent(next)}`);
      path = data.path;
      where.textContent = path;
      list.replaceChildren(...[path === "/" ? null : row("back", "Terug", path.split("/").length > 2 ? path.slice(0, path.lastIndexOf("/")) : "/"),
        ...data.entries.filter((e) => e.dir).map((e) => row("folder", e.name, `${path === "/" ? "" : path}/${e.name}`))].filter(Boolean));
    } catch (error) {
      if (next !== "/") load("/"); else toast(error.message, "error");
    }
  };
  const box = dialog("Kies een map", h("div", { class: "stack" }, where, list), [
    button("Annuleren", () => box.close()),
    button("Kies deze map", () => { if (path === "/") return; box.close(); choose(path); }, "primary"),
  ]);
  load(path);
}

// --- Verversen ---

// Vervang alleen wat veranderd is. De rest blijft staan, zodat een klik tijdens het verversen niet verloren gaat.
export function renew(box, items, make, identity = (item) => item) {
  const next = new Map(items.map((item) => {
    const key = JSON.stringify(identity(item));
    return [key, box.drawn?.get(key) || make(item)];
  }));
  box.drawn = next;
  const wanted = [...next.values()];
  for (const el of [...box.children]) if (!wanted.includes(el)) el.remove();
  wanted.forEach((el, i) => { if (box.children[i] !== el) box.insertBefore(el, box.children[i] || null); });
}

// Herhaal zolang de pagina open is.
export function every(page, ms, work) {
  const tick = async () => {
    if (!page.isConnected) return;
    // Een tabblad op de achtergrond hoeft niets te verversen.
    try { if (!document.hidden) await work(); } catch (e) { /* volgende ronde opnieuw */ }
    setTimeout(tick, ms);
  };
  setTimeout(tick, ms);
}
