// Instellingen, elk op een eigen regel.
import { h, api, attempt, button, bytes, confirmDialog, dialog, formDialog, heading, line, plural, segment, sheet, text, themeSwitch, toast, toggle } from "../core.js";
import { powerMenu } from "../power.js";

// De kleur van het bolletje is die van het thema in donker, zodat de keuze in licht en donker hetzelfde oogt.
const COLOURS = [["blauw", "Blauw", "#3f70e6"], ["oranje", "Oranje", "#f0571c"], ["petrol", "Petrol", "#1fa3b3"], ["paars", "Paars", "#8f52ff"], ["magenta", "Magenta", "#f0429f"]];

const row = (symbol, main, sub, ...controls) => { const el = line(symbol, text(main, sub), h("span", { class: "ctl" }, controls)); el.classList.add("tall"); return el; };
// Een veld met een knop Opslaan die pas verschijnt als er iets veranderd is.
function saving(field, work) {
  let kept = field.value;
  const save = button("Opslaan", async () => {
    const value = field.value.trim();
    if (await attempt(() => work(value), "Opgeslagen")) { kept = value; check(); }
  }, "primary", { hidden: true });
  const check = () => { save.hidden = field.value === kept; };
  field.addEventListener("input", check);
  field.addEventListener("keydown", (e) => { if (e.key === "Enter" && !save.hidden) save.click(); });
  return [save, field];
}

export default async function settings(page, args, session) {
  const [data, disks] = await Promise.all([api("/api/settings"), api("/api/disks")]);
  const pick = (label, options, value) => { const el = h("select", { class: "pick-wide", "aria-label": label }, options.map(([v, t]) => h("option", { value: v }, t))); el.value = value; return el; };
  const host = h("input", { class: "pick-wide", value: data.hostname, name: "hostname", "aria-label": "Servernaam", spellcheck: "false", autocomplete: "off" });
  const zone = pick("Tijdzone", data.timezones.map((z) => [z, z]), data.timezone);
  const mounts = disks.disks.filter((d) => !d.system).flatMap((d) => d.parts.filter((p) => p.mounts.length && /^(ext|xfs|btrfs)/.test(p.fstype)).map((p) => p.mounts[0]));
  const places = [["", "Systeemschijf"], ...mounts.map((m) => [m, m])];
  if (disks.appdata && !mounts.includes(disks.appdata)) places.push([disks.appdata, `${disks.appdata} (niet aangekoppeld)`]);
  const appdata = pick("Appdata", places, disks.appdata);

  const colour = segment("Kleurenthema", COLOURS.map(([id, label, dot]) => [id, h("span", { class: "tint" }, h("i", { style: `--k:${dot}` }), h("span", {}, label)), label]), document.documentElement.dataset.kleur, (id) => {
    window.setColour(id);
    attempt(() => api("/api/look", { theme: id }));
  });
  const power = button("Energie", () => powerMenu(power, session), "", { "aria-haspopup": "menu" });
  const notify = h("div", { class: "wrap" }), images = h("div", { class: "wrap" });
  const link = (label, href) => h("a", { class: "btn", href, download: "" }, label);

  page.append(heading("Instellingen"), sheet(h("div", { class: "lines settings" },
    row("drop", "Kleurenthema", "Geldt voor iedereen die inlogt", colour),
    row("sun", "Weergave", "Alleen op dit apparaat", themeSwitch()),
    row("edit", "Servernaam", "", ...saving(host, (value) => api("/api/settings", { hostname: value }))),
    row("clock", "Tijdzone", "", ...saving(zone, (value) => api("/api/settings", { timezone: value }))),
    row("folder", "Appdata", "Wijzigen verplaatst niets; bestaande apps blijven op hun plek", ...saving(appdata, (value) => api("/api/appdata", { mount: value }))),
    row("shield", "Veiligheidsupdates automatisch installeren", "Alleen van de distributie, zonder de server te herstarten",
      toggle("Veiligheidsupdates automatisch installeren", data.security_updates, (on) => api("/api/settings", { security_updates: on }))),
    notify, images,
    row("file", "Back-up", "Apps, shares, gebruikers en instellingen, zonder appdata. Er staan wachtwoorden in: bewaar het bestand veilig.",
      link("Downloaden", "/api/backup"), link("Alle composes", "/api/backup/composes"), button("Terugzetten", restore)),
    row("key", "Wachtwoord", `Van ${data.user}`, button("Wijzigen", () => formDialog("Wachtwoord wijzigen",
      [{ name: "old", label: "Huidig wachtwoord", type: "password" }, { name: "new", label: "Nieuw wachtwoord", type: "password" }], "Wijzigen",
      async (v) => { await api("/api/password", v); toast("Wachtwoord gewijzigd"); }))),
    row("power", "Server", "", power),
    row("person", `Ingelogd als ${data.user}`, "", button("Uitloggen", async () => { if (await attempt(() => api("/api/logout", {}))) location.reload(); })))));
  drawNotify(notify);
  attempt(() => drawImages(images));
}

// Ongebruikte Docker-images: alleen wat geen enkele container of app nodig heeft.
async function drawImages(box) {
  const { items, total } = await api("/api/images");
  box.replaceChildren(row("disk", "Ongebruikte Docker-images", items.length ? `${plural(items.length, "image", "images")}, ${bytes(total)}` : "Niets om op te ruimen",
    items.length ? button("Opruimen", () => confirmDialog("Ongebruikte images verwijderen", `${plural(items.length, "image", "images")} (${bytes(total)}) die geen enkele app gebruikt. Wat een app nodig heeft, blijft staan.`, "Verwijderen", async () => {
      const r = await api("/api/images/clean", {});
      toast(r.failed.length ? `${r.removed} verwijderd, ${r.failed.length} geweigerd door Docker: ${r.failed[0]}` : `${plural(r.removed, "image", "images")} verwijderd, ${bytes(r.freed)} vrijgemaakt`, r.failed.length ? "error" : "");
      await drawImages(box);
    })) : null));
}

const fromBase64 = (value) => Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

// Meldingen in de browser: per apparaat aan of uit.
async function drawNotify(box) {
  const show = (sub, ...controls) => box.replaceChildren(row("bell", "Meldingen op dit apparaat", sub, ...controls));
  const ready = window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!ready) return show("Werkt alleen via een https-adres, niet via het IP-adres. Op een iPhone eerst de pagina aan het beginscherm toevoegen.");
  let reg, sub;
  try {
    reg = await navigator.serviceWorker.register("/sw.js");
    sub = await reg.pushManager.getSubscription();
  } catch (error) { return show("Deze browser ondersteunt geen meldingen."); }
  const change = async (on) => {
    if (!on) { await api("/api/push/unsubscribe", { endpoint: sub.endpoint }); await sub.unsubscribe(); }
    else {
      if ((await Notification.requestPermission()) !== "granted") throw new Error("Meldingen zijn geweigerd in de browser");
      const { key } = await api("/api/push");
      const made = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromBase64(key) });
      await api("/api/push/subscribe", made.toJSON());
    }
    await drawNotify(box);
  };
  show("Alleen bij echte problemen, gebundeld, en niet tussen 23:00 en 07:00",
    sub ? button("Testen", () => attempt(() => api("/api/push/test", {}), "Testmelding verstuurd")) : null, toggle("Meldingen op dit apparaat", !!sub, change));
}

// Kies een back-upbestand en zet terug wat nog niet bestaat.
function restore() {
  const input = h("input", { type: "file", accept: ".json,application/json" });
  input.onchange = () => attempt(async () => {
    let backup;
    try { backup = JSON.parse(await input.files[0].text()); } catch { throw new Error("Dit is geen back-up van glanceOS"); }
    const { done, skipped } = await api("/api/backup/restore", { backup });
    dialog("Back-up teruggezet", h("div", { class: "lines dense" }, done.length ? done.map((d) => line("check", d)) : line("info", "Niets teruggezet"), skipped.map((s) => line("info", `Overgeslagen: ${s}`))));
  });
  input.click();
}
