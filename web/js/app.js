// Schil: inloggen, het menu links, meldingen en welke pagina open is.
import { h, icon, api, alive, attempt, themeSwitch, brand, every, dropReads, notices, attention, setTools, clock, remember, remembered } from "./core.js";
import { finder } from "./search.js";
import { powerMenu } from "./power.js";
import { dashboard, log } from "./pages/dashboard.js";
import apps from "./pages/apps.js";
import editor from "./pages/editor.js";
import disks from "./pages/disks.js";
import accounts from "./pages/accounts.js";
import files from "./pages/files.js";
import monitor from "./pages/monitor.js";
import settings from "./pages/settings.js";
import terminal from "./pages/terminal.js";
import updates from "./pages/updates.js";
import setup from "./pages/setup.js";

const PAGES = { dashboard, updates, logboek: log, apps, app: editor, monitor, schijven: disks, bestanden: files, gebruikers: accounts, shares: accounts, terminal, instellingen: settings };
const NAV = [["dashboard", "Dashboard", "home"], ["monitor", "Monitor", "pulse"], ["apps", "Apps", "apps"], ["schijven", "Schijven", "disk"],
  ["bestanden", "Bestanden", "folder"], ["gebruikers", "Gebruikers", "users"], ["terminal", "Terminal", "terminal"]];
const MORE = [["instellingen", "Instellingen", "settings"], ["monitor/taken", "Taakbeheer", "pulse"], ["shares", "Shares", "folder"], ["updates", "Updates", "update"], ["logboek", "Logboek", "log"], ["app", "App toevoegen", "plus"]];
const PARENT = { updates: "dashboard", logboek: "dashboard", app: "apps", shares: "gebruikers" };   // bij welke pagina in het menu iets hoort
const root = document.getElementById("root");
addEventListener("touchstart", () => {}, { passive: true });  // zonder dit toont een iPhone geen reactie bij het indrukken
let session;

function login() {
  const user = h("input", { name: "user", placeholder: "Gebruikersnaam", "aria-label": "Gebruikersnaam", autocomplete: "username", autocapitalize: "none", required: true });
  const password = h("input", { name: "password", type: "password", placeholder: "Wachtwoord", "aria-label": "Wachtwoord", autocomplete: "current-password", required: true });
  const error = h("p", { class: "bad", role: "alert", hidden: true });
  const submit = async (event) => {
    event.preventDefault();
    try { await api("/api/login", { user: user.value, password: password.value }); start(); }
    catch (e) { error.textContent = e.message; error.hidden = false; password.select(); }
  };
  root.replaceChildren(h("div", { class: "login" },
    h("div", { class: "panel" }, brand(), h("form", { onsubmit: submit }, user, password, error, h("button", { class: "btn primary", type: "submit" }, "Inloggen"))),
    h("div", { class: "under" }, h("small", { class: "soft" }, `v${session.version}`), themeSwitch())));
  user.focus();
}

// Wat aandacht vraagt, op elke pagina onder de kop: problemen, een nieuwe versie en een verbroken verbinding.
function showNotices() {
  const row = (kind, message, ...controls) => h("div", { class: "line" }, h("span", { class: `state text ${kind}` }, h("b", {}, message)), h("span", { class: "ctl" }, controls));
  const problems = (attention.problems || []).map((w) => row(w.fout ? "fout" : "deels", w.tekst, h("a", { class: "link", href: w.link }, "Bekijken")));
  const update = attention.update && attention.update !== remembered("negeren", "") && !location.hash.startsWith("#/updates") ? row("nieuw", `glanceOS ${attention.update} is beschikbaar`,
    h("a", { class: "link", href: "#/updates" }, "Bekijken"), h("button", { type: "button", class: "link soft", onclick: () => { remember("negeren", attention.update); showNotices(); } }, "Negeren")) : null;
  notices.replaceChildren(...[attention.offline ? row("fout offline", "Geen verbinding met de server", h("span", { class: "soft" }, `Gegevens van ${attention.offline}`)) : null, ...problems, update].filter(Boolean));
}

function shell() {
  const links = new Map();
  const link = ([id, label, symbol]) => { links.set(id, h("a", { href: `#/${id}`, title: label }, icon(symbol), h("span", {}, label))); return links.get(id); };
  const power = h("button", { type: "button", "aria-haspopup": "menu", onclick: () => powerMenu(power, session) }, icon("power"), h("span", {}, "Energie"), icon("down"));
  const main = h("main", { class: "main" });
  root.replaceChildren(h("div", { class: "shell" },
    h("aside", { class: "side" }, brand("a", { href: "#/dashboard" }),
      h("div", { class: "make" }, h("a", { href: "#/app" }, "App toevoegen"), h("a", { href: "#/app", title: "App toevoegen", "aria-label": "App toevoegen" }, icon("plus"))),
      h("nav", { class: "nav", "aria-label": "Pagina's" }, NAV.map(link)),
      h("div", { class: "low" }, link(MORE[0]), h("hr"), power)),
    main));
  // Rechts in de kop van elke pagina. Op een telefoon ook de knoppen die anders links staan.
  setTools(() => [finder([...NAV, ...MORE]),
    h("button", { type: "button", class: "sq theme", title: "Licht of donker", "aria-label": "Licht of donker", onclick: () => window.setTheme(document.documentElement.dataset.theme === "donker" ? "licht" : "donker") }, icon("sun", "sun"), icon("moon", "moon")),
    h("a", { class: "sq phone", href: "#/instellingen", title: "Instellingen", "aria-label": "Instellingen" }, icon("settings")),
    h("a", { class: "sq btn primary phone", href: "#/app", title: "App toevoegen", "aria-label": "App toevoegen" }, icon("plus"))]);

  let shown = "";
  const route = () => {
    const [asked, ...rest] = location.hash.replace(/^#\//, "").split("/");
    const id = PAGES[asked] ? asked : "dashboard", parent = PARENT[id] || id;
    document.querySelectorAll("dialog").forEach((d) => { d.close(); d.remove(); });  // sluiten verbreekt ook een open terminal
    document.querySelector(".menu")?.remove();
    // Alleen een andere pagina komt in beeld glijden; een ander tabblad staat er meteen.
    const page = h("div", { class: `page${parent === shown ? "" : " enter"}` });
    shown = parent;
    main.replaceChildren(page);
    main.scrollTop = 0;
    for (const [key, el] of links) if (key === parent) el.setAttribute("aria-current", "page"); else el.removeAttribute("aria-current");
    showNotices();
    attempt(() => PAGES[id](page, rest.map(decodeURIComponent), session));
  };
  const alerts = async () => {
    const data = await api("/api/warnings");
    Object.assign(attention, { problems: data.warnings, update: data.update });
    showNotices();
    dispatchEvent(new Event("aandacht"));
    // Een pagina die net voor het wisselen klaar was kan dit vak hebben meegenomen.
    if (!notices.isConnected) main.querySelector(".top")?.after(notices);
  };
  // Eén gemiste controle zegt nog niets; bij de tweede verschijnt de melding, met de tijd van de laatste gegevens.
  let missed = 0, seen = new Date();
  const connection = async () => {
    if (await alive()) {
      missed = 0;
      seen = new Date();
      if (attention.offline) { attention.offline = null; showNotices(); }
      return;
    }
    if (++missed < 2) return;
    dropReads();
    if (!attention.offline) { attention.offline = clock(seen); showNotices(); }
  };
  window.onhashchange = route;
  route();
  attempt(alerts);
  every(main, 15000, alerts);
  every(main, 4000, connection);
}

async function start() {
  try { session = await api("/api/session"); }
  catch (e) { root.replaceChildren(h("div", { class: "login" }, e.message)); setTimeout(start, 3000); return; }
  document.title = `${session.host} · glanceOS`;
  window.setColour(session.theme);
  if (!session.user) { window.onhashchange = null; login(); }
  else if (session.setup) setup(root, start);
  else shell();
}
start();
