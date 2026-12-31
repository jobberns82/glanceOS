// Apps: logo's op tegels, slepen voor de volgorde, en per app een menu met alles wat kan.
import { h, api, attempt, icon, iconButton, menu, toast, dialog, confirmDialog, every, renew, jobNote, calm, heading, sheet, facts, line, text, state } from "../core.js";

// Hoe groot het vakje is, bepaalt de plek waar het staat (zie .logo in pages.css).
export function logo(app) {
  if (app.logo) return h("img", { class: "logo", src: `/api/apps/${app.name}/logo?v=${app.logo}`, alt: "", draggable: "false" });
  const words = (app.title || app.name).split(/[\s-]+/).filter(Boolean);
  return h("span", { class: "logo", "aria-hidden": "true" }, (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase());
}
export const address = (app) => app.url || (app.port ? `${location.protocol === "https:" ? "http:" : location.protocol}//${location.hostname}:${app.port}` : "");
const STATES = { aan: "Actief", deels: "Deels actief", uit: "Gestopt" };
export const stateLabel = (app) => state(app.state, STATES[app.state]);
// Met de muis geeft rechtsklikken hetzelfde menu als de drie puntjes.
export const contextMenu = (app) => (e) => {
  if (!matchMedia("(pointer: fine)").matches) return;
  e.preventDefault();
  more({ getBoundingClientRect: () => new DOMRect(e.clientX, e.clientY) }, app());
};

export const act = (name, action, service) => attempt(() => api(`/api/apps/${name}/action`, { action, service }));
export const version = ({ versie: [now, next] }) => (!next ? "Nieuwe versie" : !now ? next : now === next ? `${next}, vernieuwd` : `${now} → ${next}`);
export const updateDialog = (app) => confirmDialog(`${app.title} bijwerken`, `${version(app)}. De app herstart even.`, "Bijwerken", () => api(`/api/apps/${app.name}/action`, { action: "update" }), "primary");

async function showLogs(name, service) {
  const data = await api(`/api/apps/${name}/logs${service ? `?service=${encodeURIComponent(service)}` : ""}`);
  const pre = h("pre", {}, data.logs || "Nog geen logregels");
  dialog(`Logs van ${service || name}`, pre, [], true);
  pre.scrollTop = pre.scrollHeight;
}

async function showInfo(app) {
  const data = await api(`/api/apps/${app.name}/info`);
  dialog(`Info over ${app.title}`, h("div", { class: "stack" },
    facts([["Appdata", data.appdata], ["Compose", data.folder], ...data.containers.map((c) => [c.service, `${c.image}, ${c.status}`])]),
    data.mounts.length ? h("div", {}, h("h3", {}, "Mappen"), h("div", { class: "mono soft" }, data.mounts.map((m) => h("div", {}, m.host)))) : null), [], true);
}

function openTerminal(container) {
  import("./terminal.js").then(({ connect }) => {
    const box = h("div", { class: "terminal" });
    const d = dialog(`Terminal in ${container}`, box, [], true);
    d.el.addEventListener("close", connect(box, container));
  });
}

function containers(app) {
  const own = (name, label, work) => iconButton(name, label, () => { work(); d.close(); });
  const d = dialog(`Containers van ${app.title}`, h("div", { class: "lines" }, app.containers.map((c) => {
    const on = c.state === "running";
    return line(state(on ? "aan" : "uit", ""), text(c.service, c.status), h("span", { class: "ctl" }, own("restart", "Herstarten", () => act(app.name, "restart", c.service)),
      own(on ? "stop" : "play", on ? "Stoppen" : "Starten", () => act(app.name, on ? "stop" : "start", c.service)),
      iconButton("log", "Logs", () => attempt(() => showLogs(app.name, c.service))), on ? iconButton("terminal", "Terminal", () => openTerminal(c.name)) : null));
  })), [], true);
}

// Alles wat met een app kan. editing: het menu staat op de pagina van de app zelf.
export function more(anchor, app, editing = false) {
  const on = app.state !== "uit", running = app.containers.filter((c) => c.state === "running");
  menu(anchor, [
    app.update && ["update", "Bijwerken", () => updateDialog(app)],
    on ? ["stop", "Stoppen", () => act(app.name, "stop")] : ["play", "Starten", () => act(app.name, "start")],
    ["restart", "Herstarten", () => act(app.name, "restart")],
    ["log", "Logs", () => attempt(() => showLogs(app.name))],
    !editing && ["edit", "Bewerken", () => { location.hash = `#/app/${app.name}`; }],
    running.length && ["terminal", "Terminal", () => openTerminal(running[0].name)],
    app.containers.length > 1 && ["apps", "Containers", () => containers(app)],
    ["info", "Info", () => attempt(() => showInfo(app))],
    ["download", "Compose downloaden", () => { location.href = `/api/apps/${app.name}/compose`; }],
    ["shield", "Rechten herstellen", () => act(app.name, "rechten")],
    ["trash", "Verwijderen", () => confirmDialog(`${app.title} verwijderen`, "De app stopt en de compose wordt verwijderd. De gegevens (appdata) blijven staan.", "Verwijderen", async () => {
      await api(`/api/apps/${app.name}/action`, { action: "delete" });
      if (editing) location.hash = "#/apps";
    }), "danger"],
  ]);
}

// Een klik op de tegel opent de app. Zonder adres is er niets te openen, dan komt het menu.
function tile(app) {
  const link = address(app), where = link ? new URL(link) : null;
  const short = !where ? "geen poort" : where.hostname === location.hostname && where.port ? `:${where.port}` : where.host;
  const dots = iconButton("dots", "Meer", () => more(dots, app), { "aria-haspopup": "menu" });
  return h("div", { class: `tile ${app.state}`, "data-app": app.name, oncontextmenu: contextMenu(() => app) },
    link ? h("a", { class: "open", href: link, target: "_blank", rel: "noopener", draggable: "false", title: `${app.title} openen`, "aria-label": `${app.title} openen` })
      : h("button", { type: "button", class: "open", title: app.title, "aria-label": `Meer over ${app.title}`, onclick: () => more(dots, app) }),
    h("span", { class: "face" }, logo(app), // Draaien is gewoon; alleen iets anders krijgt een bolletje.
      app.state === "aan" ? null : h("span", { class: `dot ${app.state}`, role: "img", "aria-label": STATES[app.state], title: STATES[app.state] }),
      app.update ? h("button", { type: "button", class: "fresh", title: version(app), onclick: () => updateDialog(app) }, "Update") : null),
    h("b", { class: "cut" }, app.title), h("span", { class: "where cut" }, short), dots);
}

// Zolang er nog niets staat: de knop om te beginnen.
export const noApps = () => h("div", { class: "empty", hidden: true }, h("p", {}, "Nog geen apps"), h("p", { style: "margin-top:.75rem" }, h("a", { class: "btn primary", href: "#/app" }, icon("plus"), "App toevoegen")));

// Volgorde slepen: met de muis na een kleine beweging, met een vinger na even vasthouden.
// De tegel blijft precies onder de vinger, de andere schuiven soepel op. Een gewone klik opent de app zoals altijd.
const GLIDE = { duration: 280, easing: "cubic-bezier(.2, .8, .2, 1)" };

function sortable(grid, done) {
  let tile = null, start = null, last = null, hold = null, timer = 0, moved = false;
  const stopScroll = (e) => e.preventDefault();
  const noClick = (e) => { e.preventDefault(); e.stopPropagation(); };
  // De vaste plek van een tegel, ook als die nog onderweg is.
  const place = (el) => {
    const box = grid.getBoundingClientRect();
    return { left: box.left + el.offsetLeft, top: box.top + el.offsetTop };
  };
  const follow = () => {
    const { left, top } = place(tile);
    tile.style.transform = `translate(${last[0] - hold[0] - left}px, ${last[1] - hold[1] - top}px) scale(1.02)`;
  };
  // Verplaats en laat de andere tegels doorlopen vanaf waar ze nu te zien zijn.
  const shift = (change) => {
    const others = [...grid.children].filter((el) => el !== tile), before = others.map((el) => el.getBoundingClientRect());
    change();
    if (calm.matches) return;
    others.forEach((el, i) => {
      el.getAnimations().filter((a) => a.id === "schuif").forEach((a) => a.cancel());
      const now = el.getBoundingClientRect(), x = before[i].left - now.left, y = before[i].top - now.top;
      if (x || y) el.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], { ...GLIDE, id: "schuif" });
    });
  };
  const begin = () => {
    const { left, top } = place(tile);
    moved = true;
    hold = [start[0] - left, start[1] - top];
    grid.classList.add("sorting");
    tile.classList.add("dragging");
    addEventListener("touchmove", stopScroll, { passive: false });
    follow();
  };
  const land = (el) => {
    const from = el.style.transform;
    el.style.transform = "";
    const rest = () => { el.classList.remove("dragging"); if (!tile) grid.classList.remove("sorting"); };
    if (calm.matches) return rest();
    el.animate([{ transform: from }, { transform: "none" }], GLIDE).finished.then(rest, rest);
  };
  const end = () => {
    clearTimeout(timer);
    for (const [type, fn] of [["pointermove", move], ["pointerup", end], ["pointercancel", end], ["touchmove", stopScroll]]) removeEventListener(type, fn);
    const dropped = moved ? tile : null;
    tile = null;
    if (!dropped) return;
    land(dropped);
    addEventListener("click", noClick, { capture: true, once: true });
    setTimeout(() => removeEventListener("click", noClick, true), 50);
    done([...grid.children].map((t) => t.dataset.app));
  };
  const move = (e) => {
    last = [e.clientX, e.clientY];
    const far = Math.hypot(last[0] - start[0], last[1] - start[1]) > 6;
    if (!moved && far) { if (e.pointerType === "mouse") begin(); else return end(); }
    if (!moved) return;
    const over = [...grid.children].find((el) => {
      const { left, top } = place(el);
      return last[0] >= left && last[0] < left + el.offsetWidth && last[1] >= top && last[1] < top + el.offsetHeight;
    });
    if (over && over !== tile) {
      const list = [...grid.children];
      shift(() => (list.indexOf(tile) < list.indexOf(over) ? over.after(tile) : over.before(tile)));
    }
    follow();
  };
  grid.addEventListener("pointerdown", (e) => {
    if (tile || e.button || e.target.closest("button:not(.open)")) return;
    tile = e.target.closest(".tile");
    if (!tile) return;
    start = last = [e.clientX, e.clientY];
    moved = false;
    if (e.pointerType !== "mouse") timer = setTimeout(begin, 400);
    addEventListener("pointermove", move);
    addEventListener("pointerup", end);
    addEventListener("pointercancel", end);
  });
  return () => tile !== null;  // al vanaf het indrukken: de tegel onder de muis mag niet vervangen worden
}

const FILTERS = [["alle", "Alle", () => true], ["actief", "Actief", (a) => a.state !== "uit"], ["gestopt", "Gestopt", (a) => a.state === "uit"]];

export default async function apps(page) {
  const notes = h("div"), grid = h("div", { class: "tiles" }), empty = noApps(), nothing = h("p", { class: "empty", hidden: true }, "Geen app in dit filter");
  const hint = h("p", { class: "hint", hidden: true }, "Rechtsklikken op een app geeft de opties. Slepen verandert de volgorde.");
  const filters = h("div", { class: "flt", role: "group", "aria-label": "Filter apps" });
  let filter = "alle", shown = "", last = null, updating = new Set();
  // Gefilterde tegels blijven staan maar zijn niet te zien, zodat slepen de volgorde van alle apps bewaart.
  const select = () => {
    const fits = FILTERS.find(([id]) => id === filter)[2];
    filters.replaceChildren(...FILTERS.map(([id, label, test]) => h("button", { type: "button", "aria-pressed": String(id === filter), onclick: () => { filter = id; select(); } }, label, h("span", {}, last.apps.filter(test).length))));
    last.apps.forEach((app, i) => { grid.children[i].hidden = !fits(app); });
    filters.hidden = hint.hidden = !last.apps.length;
    nothing.hidden = !last.apps.length || last.apps.some(fits);
  };
  page.append(heading("Apps", {}, h("a", { class: "btn primary wide", href: "#/app" }, icon("plus"), "App toevoegen")), sheet(notes, filters, grid, nothing, empty, hint));
  const dragging = sortable(grid, (names) => attempt(() => api("/api/apps/order", { names })));
  const draw = async () => {
    const data = await api("/api/apps");
    if (dragging()) return;                                        // pas na het ophalen kijken: het slepen kan intussen begonnen zijn
    last = data;
    const signature = JSON.stringify(data, (key, value) => (key === "cpu" || key === "mem" ? undefined : value));
    if (signature === shown) return;
    shown = signature;
    const busy = (a) => data.jobs[`app:${a.name}`]?.status === "bezig" || data.wacht.includes(a.name);
    for (const app of data.apps) if (updating.has(app.name) && !app.update && !busy(app)) toast(`${app.title} is bijgewerkt`);
    updating = new Set(data.apps.filter((a) => a.update && busy(a)).map((a) => a.name));
    notes.replaceChildren(...Object.values(data.jobs).filter((j) => j.key.startsWith("app:")).map((j) => jobNote(j, async () => { await api("/api/jobs/clear", { key: j.key }); shown = ""; await draw(); })).filter(Boolean),
      ...data.apps.flatMap((app) => app.outside.map((outside) => h("div", { class: "note" }, `${app.title} gebruikt ${outside.pad} buiten de appdata. `,
        h("button", { type: "button", class: "link", onclick: () => confirmDialog("Eigenaar aanpassen", `Alles in ${outside.pad} krijgt eigenaar ${outside.uid}:${outside.gid}. Alleen nodig als de app er niet in kan schrijven.`, "Aanpassen",
          () => api(`/api/apps/${app.name}/give`, { path: outside.pad }), "primary") }, "Eigenaar aanpassen")))));
    renew(grid, data.apps, tile, ({ cpu, mem, controle, ...rest }) => ({ ...rest, containers: rest.containers.map((c) => [c.name, c.state]) }));
    empty.hidden = data.apps.length > 0;
    select();
  };
  await draw();
  every(page, 2500, draw);
  // Zoeken naar app-updates gebeurt op de server, hooguit eens per uur; het resultaat verschijnt vanzelf op de tegels.
  api("/api/app-updates/check", { open: true }).catch(() => {});
}
