// Updates: glanceOS zelf, de apps en het systeem. Tabblad van het dashboard.
import { h, api, attempt, button, dialog, every, jobNote, line, plural, text, toast } from "../core.js";
import { logo, act, version } from "./apps.js";
import { serverPage } from "./server.js";

// Na bijwerken of terugdraaien wachten tot de nieuwe versie antwoordt.
function waitFor(wanted) {
  dialog("Bijwerken", h("p", { class: "soft" }, `glanceOS ${wanted} wordt geïnstalleerd. De pagina ververst vanzelf.`));
  let tries = 0;
  const poll = async () => {
    tries++;
    try { if ((await api("/api/session")).version === wanted) return location.reload(); } catch (e) { /* de dienst herstart */ }
    if (tries > 150) return toast("Het bijwerken duurt te lang. Kijk in het logboek.", "error");
    setTimeout(poll, 2000);
  };
  setTimeout(poll, 2000);
}

function release(wanted, notes, verb, path) {
  const box = dialog(`glanceOS ${wanted}`, notes ? h("pre", {}, notes) : h("p", { class: "soft" }, `Terug naar versie ${wanted}. Je instellingen en apps blijven staan.`), [
    button("Annuleren", () => box.close()),
    button(verb, async () => { if (await attempt(() => api(path, { version: wanted }))) { box.close(); waitFor(wanted); } }, "primary")]);
}

export default async function updates(page, args, session) {
  const notes = h("div"), own = h("section"), apps = h("section"), system = h("section");
  const server = serverPage(page, "updates", session);
  const find = button("Updates zoeken", async () => {
    await attempt(async () => { await Promise.all([api("/api/updates/refresh", {}), api("/api/app-updates/check", {})]); });
    await attempt(() => draw(true));
  });
  page.append(h("div", { class: "panel fill" }, notes, own, apps, system));
  let busy = false, searching = false, shown = "";

  function drawOwn(g) {
    const older = h("select", { class: "when-pick", "aria-label": "Oudere versie" }, (g.older.length ? g.older : [g.previous]).filter(Boolean).map((v) => h("option", { value: v }, v)));
    if (g.previous) older.value = g.previous;
    const back = older.options.length ? line("back", "Terug naar een oudere versie", h("span", { class: "ctl" }, older, button("Terugdraaien", () => release(older.value, "", "Terugdraaien", "/api/updates/rollback")))) : null;
    back?.classList.add("tall");                                   // op een telefoon komen de knoppen onder de tekst
    own.replaceChildren(h("h2", {}, "glanceOS", h("span", { class: "end" }, find)), h("div", { class: "lines" },
      line("home", text(`Versie ${g.current}`, g.problem || (g.new ? `${g.new.version} is beschikbaar` : "Actueel")),
        g.new ? button("Bekijken", () => release(g.new.version, g.new.notes, "Bijwerken", "/api/updates/glanceos"), "primary") : null),
      back));
  }
  function drawApps({ apps: all, jobs, wacht }) {
    const fresh = all.filter((a) => a.update), unknown = all.filter((a) => a.controle);
    const working = (a) => jobs[`app:${a.name}`]?.status === "bezig" || wacht.includes(a.name);
    apps.replaceChildren(h("h2", {}, "Apps", fresh.length > 1 ? h("span", { class: "end" }, button("Alle apps bijwerken", async () => { await attempt(() => api("/api/app-updates/all", {})); await draw(); }, "primary", { disabled: fresh.some(working) })) : null),
      h("div", { class: "lines" },
        fresh.map((a) => line(logo(a), text(a.title, jobs[`app:${a.name}`]?.status === "mislukt" ? "Bijwerken mislukt" : version(a)),
          working(a) ? h("span", { class: "soft" }, wacht.includes(a.name) ? "Wacht op de vorige" : "Bezig met bijwerken…") : button("Bijwerken", async () => { await act(a.name, "update"); await draw(); }))),
        fresh.length ? null : line("check", all.length ? "Alle apps zijn actueel" : "Nog geen apps"),
        unknown.length ? line("info", text("Niet te controleren", unknown.map((a) => `${a.title} (${a.controle})`).join(", "))) : null));
  }
  function drawSystem(list) {
    system.replaceChildren(h("h2", {}, "Systeem", list.length ? h("span", { class: "end" }, button("Systeem bijwerken", async () => { await attempt(() => api("/api/updates/system", {})); await draw(); }, "primary", { disabled: busy })) : null),
      h("div", { class: "lines dense" }, list.length ? [line("update", plural(list.length, "update", "updates")), list.map((p) => line("tag", p.name, h("span", { class: "value cut" }, `${p.old} → ${p.new}`)))]
        : line("check", "Geen updates bekend")));
  }
  async function draw(fresh) {
    const [data, all] = await Promise.all([api(`/api/updates${fresh ? "?fresh=1" : ""}`), api("/api/apps")]);
    const signature = JSON.stringify([data, all.apps.map((a) => [a.name, a.title, a.update, a.versie, a.controle]), all.jobs, all.wacht, all.zoekt]);
    if (signature === shown) return;                               // niets nieuws: een geopende keuzelijst blijft staan
    shown = signature;
    const was = busy;
    busy = data.job?.status === "bezig";
    if (was && data.job?.status === "klaar") toast(`${data.job.titel}: klaar`);
    if ((was && !busy) || (searching && !all.zoekt)) server.refresh().catch(() => {});
    searching = all.zoekt;
    notes.replaceChildren(jobNote(data.job) || "");
    drawOwn(data.glanceos);
    drawApps(all);
    drawSystem(data.system);
  }
  await draw();
  every(page, 2500, () => draw());
}
