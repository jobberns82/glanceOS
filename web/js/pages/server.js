// De kop van het dashboard met de servernaam, de belangrijkste feiten en de tabbladen. Ook boven Updates en Logboek.
import { h, icon, api, attempt, every, heading, facts, since, dayName, plural, attention } from "../core.js";
import { powerMenu } from "../power.js";

const TABS = [["dashboard", "Overzicht"], ["dashboard/apps", "Apps"], ["updates", "Updates"], ["logboek", "Logboek"]];
let known = null, waiting = null;                                  // van de vorige keer, zodat een ander tabblad niet leeg begint

export function serverPage(page, tab, session, onData = () => {}) {
  const box = h("div", { class: "facts" }), count = h("small", { hidden: true });
  const name = h("h2", { class: "cut" }, session.host);
  const power = h("button", { type: "button", class: "pick", "aria-haspopup": "menu", onclick: () => powerMenu(power, session) }, h("u"), "Actief", icon("down"));
  const paint = () => {
    const problems = attention.problems?.length;
    const status = problems === undefined ? "–" : problems ? h("span", { class: "warn" }, plural(problems, "melding", "meldingen")) : "Alles in orde";
    box.replaceChildren(...facts([["Status", status], ["Draait sinds", known ? dayName(new Date(known.info.boot * 1000)) : "–"],
      ["Back-up", known ? (known.backup ? since(known.backup) : "Nog geen") : "–"], ["Bijgewerkt", known ? (known.updated ? since(known.updated) : "Onbekend") : "–"]]).children);
    count.hidden = !waiting;
    count.textContent = waiting || "";
  };
  const told = () => { if (page.isConnected) paint(); else removeEventListener("aandacht", told); };
  addEventListener("aandacht", told);
  page.append(heading("Serveroverzicht", { trail: [["Dashboard", "#/dashboard"], [session.host]] }, h("a", { class: "btn wide", href: "/api/backup", download: "" }, "Back-up downloaden")),
    h("section", { class: "panel hd" }, name, box,
      h("nav", { class: "tabs", "aria-label": "Server" }, TABS.map(([id, label]) => h("a", { href: `#/${id}`, "aria-current": id === tab ? "page" : null }, label, id === "updates" ? count : null))),
      h("div", {}, power)));
  paint();
  const draw = async () => { known = await api("/api/dashboard"); paint(); onData(known); };
  // Los van de rest: zoeken naar systeemupdates kan even duren.
  const updates = async () => { const u = await api("/api/updates/count"); waiting = u.apps + u.system + (u.glanceos ? 1 : 0); paint(); if (known) onData(known); };
  if (known) onData(known);
  // Eerst het verversen aanzetten: mislukt de eerste keer ophalen, dan herstelt de pagina zichzelf.
  every(page, 5000, draw);
  every(page, 60000, updates);
  attempt(draw);
  updates().catch(() => {});
  return { refresh: () => Promise.all([draw(), updates()]) };
}
export const waitingUpdates = () => waiting;
