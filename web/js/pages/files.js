// Bestanden: map aanmaken, kopiëren, knippen, plakken en verwijderen.
import { h, api, attempt, button, iconButton, formDialog, confirmDialog, jobNote, every, bytes, icon, heading, sheet, text } from "../core.js";

let clipboard = null;                                              // blijft bestaan als je naar een andere pagina gaat

export default async function files(page, [start]) {
  let path = start || "/", before = "";
  const selected = new Set();
  const trail = h("nav", { class: "path", "aria-label": "Map" }), tools = h("span", { class: "check" }), notes = h("div"), list = h("div", { class: "lines dense" });
  const full = (name) => `${path === "/" ? "" : path}/${name}`;
  const make = button("Nieuwe map", () => formDialog("Nieuwe map", [{ name: "name", label: "Naam" }], "Aanmaken", async (v) => { await api("/api/files/folder", { path, name: v.name }); await draw(); }), "", { symbol: "plus" });
  page.append(heading("Bestanden", {}, make), sheet(h("div", { class: "files-bar" }, trail, tools), notes, list));

  const take = (move) => { clipboard = { sources: [...selected].map(full), move }; bar(); };
  const remove = () => {
    const sources = [...selected].map(full), what = sources.length === 1 ? [...selected][0] : `${sources.length} items`;
    confirmDialog("Verwijderen", `${what} definitief verwijderen? Dit kan niet ongedaan worden gemaakt.`, "Verwijderen", async () => {
      await api("/api/files/delete", { sources });
      if (clipboard) clipboard.sources = clipboard.sources.filter((s) => !sources.includes(s));
      setTimeout(() => attempt(poll), 500);
    });
  };
  // Knoppen die nu iets kunnen doen: met een selectie kopiëren, knippen en verwijderen, met iets op het klembord plakken.
  function bar() {
    make.hidden = path === "/";
    tools.replaceChildren(...[
      selected.size ? [h("span", { class: "soft" }, `${selected.size} gekozen`), iconButton("copy", "Kopiëren", () => take(false)), iconButton("cut", "Knippen", () => take(true)), iconButton("trash", "Verwijderen", remove)] : [],
      clipboard?.sources.length && path !== "/" ? button(`Plakken (${clipboard.sources.length})`, () => attempt(async () => {
        await api("/api/files/paste", { path, ...clipboard });
        if (clipboard.move) clipboard = null;
        bar();
        setTimeout(() => attempt(poll), 500);
      }), "primary") : []].flat());
  }
  async function draw() {
    const data = await api(`/api/files?path=${encodeURIComponent(path)}`);
    path = data.path;
    selected.clear();
    const parts = path.split("/").filter(Boolean);
    const step = (label, to) => h("button", { type: "button", class: "btn", "aria-current": to === path ? "page" : null, onclick: () => open(to) }, label);
    trail.replaceChildren(step("Start", "/"), ...parts.map((p, i) => step(p, `/${parts.slice(0, i + 1).join("/")}`)));
    list.replaceChildren(...(data.entries.length ? data.entries.map((e) => h("div", { class: "line" },
      path === "/" ? null : h("input", { type: "checkbox", "aria-label": `${e.name} selecteren`, onchange: (ev) => { if (ev.target.checked) selected.add(e.name); else selected.delete(e.name); bar(); } }),
      icon(e.dir ? "folder" : "file"), e.dir ? h("button", { type: "button", class: "text", onclick: () => open(full(e.name)) }, e.name) : text(e.name),
      h("span", { class: "value phone-off" }, e.dir ? "" : bytes(e.size)), h("span", { class: "value date" }, e.mtime ? new Date(e.mtime * 1000).toLocaleDateString("nl-NL") : ""))) : [h("p", { class: "empty" }, "Lege map")]));
    bar();
  }
  const open = (next) => { path = next; attempt(draw); };
  const clear = () => api("/api/jobs/clear", { key: "bestanden" });
  async function poll() {
    const job = (await api("/api/jobs")).jobs.bestanden, now = job?.status || "";
    if (now === before) return;
    before = now;
    notes.replaceChildren(jobNote(job, async () => { await clear(); await poll(); }) || "");
    if (now === "klaar") { await clear(); before = ""; }
    // Alleen verversen als een taak net afgelopen is; anders raak je steeds je selectie kwijt.
    if (now === "klaar" || now === "mislukt") await draw();
  }
  await draw();
  await poll();
  every(page, 1500, poll);
}
