// Dashboard: gegevens van de server, belasting van vandaag, schijven en apps. En de tabbladen Apps en Logboek.
import { h, icon, iconButton, api, attempt, every, menu, renew, facts, number, percent, bytes, remember, remembered } from "../core.js";
import { dayChart, rings } from "../chart.js";
import { serverPage, waitingUpdates } from "./server.js";
import { address, more, contextMenu, stateLabel, updateDialog, noApps } from "./apps.js";

const ORDER = { Geheugen: (a, b) => b.mem - a.mem, Processor: (a, b) => b.cpu - a.cpu, Naam: (a, b) => a.title.localeCompare(b.title, "nl") };
const byName = ORDER.Naam;
const shortCpu = (name) => name.replace(/\((R|TM)\)| CPU| Processor| (with|w\/) .*$| @.*$/g, "").replace(/\s+/g, " ").trim();

function appRow(first) {
  const link = address(first), order = h("span", { class: "soft" }), cpu = h("span"), mem = h("span");
  let now = first;
  const dots = iconButton("dots", `Meer over ${first.title}`, () => more(dots, now), { "aria-haspopup": "menu" });
  const el = h("div", { class: "tb apps", "data-app": first.name, oncontextmenu: contextMenu(() => now) }, order,
    link ? h("a", { href: link, target: "_blank", rel: "noopener", title: `${first.title} openen` }, first.title) : h("span", {}, first.title), cpu, mem,
    h("span", { class: "x" }, first.port ? `:${first.port}` : "–"),
    h("span", { class: "x" }, first.update ? h("button", { type: "button", class: "state nieuw", onclick: () => updateDialog(now) }, "Update") : stateLabel(first)), dots);
  el.set = (app, at) => {
    now = app;
    const off = app.state === "uit";
    order.textContent = at + 1;
    cpu.textContent = off ? "–" : percent(app.cpu);
    mem.textContent = off ? "–" : bytes(app.mem);
  };
  return el;
}

// De tabel met apps, op volgorde van geheugen, processor of naam. limit: hoeveel er hooguit te zien zijn.
function appTable(title, limit = Infinity) {
  let sort = remembered("volgorde", "Geheugen"), apps = null;
  if (!ORDER[sort]) sort = "Geheugen";
  const rows = h("div", { class: "rows" }), none = noApps(), label = h("span");
  const head = h("div", { class: "tb apps th" }, ["Nr", "App", "Processor", "Geheugen"].map((t) => h("span", {}, t)), h("span", { class: "x" }, "Poort"), h("span", { class: "x" }, "Status"), h("span"));
  const pick = h("button", { type: "button", class: "pick end", "aria-haspopup": "menu", title: "Volgorde", onclick: () => menu(pick, Object.keys(ORDER).map((name) =>
    [name === sort ? "check" : { Geheugen: "pulse", Processor: "pulse", Naam: "log" }[name], name, () => { sort = name; remember("volgorde", name); draw(); }])) }, label, icon("down"));
  // De koppen staan boven de rijen in hetzelfde vak, zodat de tinten om en om blijven kloppen.
  function draw() {
    label.textContent = sort;
    if (!apps) return;
    const list = apps.slice().sort((a, b) => (a.state === "uit") - (b.state === "uit") || ORDER[sort](a, b) || byName(a, b)).slice(0, limit);
    renew(rows, list, appRow, ({ cpu, mem, containers, versie, controle, ...rest }) => rest);
    list.forEach((app, i) => rows.children[i].set(app, i));
    head.hidden = !list.length;
    none.hidden = !!list.length;
  }
  draw();
  return { el: h("section", { class: "panel" }, h("h2", {}, title, pick), head, rows, none), set(next) { apps = next; draw(); } };
}

function overview(page, session) {
  const about = h("div", { class: "kv" }), load = dayChart(), period = h("span", { class: "end soft" }), disks = h("div", { class: "viz" }), apps = appTable("Apps", 6);
  let drawn = "";
  serverPage(page, "dashboard", session, (data) => {
    const live = data.live, running = data.apps.filter((a) => a.state !== "uit").length, updates = waitingUpdates();
    about.replaceChildren(...facts([["Systeem", data.info.system], ["Processor", shortCpu(data.info.cpu), data.info.cpu], ["Geheugen", `${number(live.mem_used / 1e9, 1)} van ${bytes(live.mem_total)}`],
      ["Actieve apps", `${running} van ${data.apps.length}`], ["Updates", updates === null ? "–" : updates ? h("a", { class: "link", href: "#/updates" }, String(updates)) : "Geen"]]).children);
    load.live(live.cpu, live.mem);
    apps.set(data.apps);
    const now = JSON.stringify(data.storage);
    if (now !== drawn) { drawn = now; disks.replaceChildren(rings(data.storage)); }
  });
  page.append(h("div", { class: "half dash" },
    h("section", { class: "panel" }, h("h2", {}, "Informatie"), about),
    h("section", { class: "panel lit" }, h("h2", {}, "Belasting", period), load.el),
    h("section", { class: "panel" }, h("h2", {}, "Schijven"), disks), apps.el));
  const day = async () => { period.textContent = load.set(await api("/api/monitor/day")); };
  attempt(day);
  every(page, 60000, day);
}

export function dashboard(page, [tab], session) {
  if (tab !== "apps") return overview(page, session);
  const table = appTable("Alle apps");
  table.el.classList.add("fill");
  serverPage(page, "dashboard/apps", session, (data) => table.set(data.apps));
  page.append(table.el);
}

export async function log(page, args, session) {
  const list = h("div", { class: "lines log" });
  serverPage(page, "logboek", session);
  page.append(h("section", { class: "panel fill" }, h("h2", {}, "Logboek"), list));
  const { entries } = await api("/api/log");
  const when = (s) => { const d = new Date(s * 1000); return `${d.toLocaleDateString("nl-NL", { day: "numeric", month: "short" })} ${d.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" })}`; };
  list.replaceChildren(...(entries.length ? entries.map((e) => h("div", { class: "line" }, h("span", { class: "when", title: new Date(e.tijd * 1000).toLocaleString("nl-NL") }, when(e.tijd)),
    h("span", { class: "kind-name cut" }, e.soort), h("span", { class: `text ${e.niveau === "fout" ? "bad" : ""}` }, e.tekst))) : [h("p", { class: "empty" }, "Nog niets gebeurd")]));
}
