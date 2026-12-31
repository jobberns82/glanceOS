// Herstarten, uitgesteld opstarten en uitschakelen.
import { h, api, alive, menu, dialog, button, attempt, confirmDialog } from "./core.js";

// Wacht tot de server weg is en weer terugkomt, en laad dan opnieuw.
function waitForServer(title, message) {
  dialog(title, h("p", { class: "soft" }, message));
  let gone = false;
  const check = async () => {
    if (!await alive()) gone = true;
    else if (gone) return location.reload();
    setTimeout(check, 3000);
  };
  setTimeout(check, 3000);
}

function startLater() {
  const time = h("input", { type: "time", value: "07:00", required: true });
  const box = dialog("Uitgesteld opstarten", h("div", { class: "stack" },
    h("p", { class: "soft" }, "De server gaat nu uit en start vanzelf weer op de gekozen tijd. Tot dan zijn je apps niet bereikbaar."),
    h("label", { class: "field" }, "Opstarten om (tijd van de server)", time),
    h("p", { class: "soft" }, "Je moederbord heeft een wekker, maar of die ook werkt als de server helemaal uit is, blijkt pas in de praktijk. Probeer het de eerste keer als je erbij bent. De aan-knop werkt altijd.")), [
    button("Annuleren", () => box.close()),
    button("Uitschakelen en plannen", async () => {
      const at = time.value;
      if (!await attempt(() => api("/api/power", { what: "later", time: at }))) return;
      box.close();
      waitForServer("Server gaat uit", `De server start om ${at} weer op. Deze pagina laadt dan vanzelf opnieuw.`);
    }, "danger")]);
}

export const powerMenu = (anchor, session) => menu(anchor, [
  ["restart", "Herstarten", () => confirmDialog("Server herstarten", "Alle apps stoppen even. glanceOS is na de herstart vanzelf weer bereikbaar.", "Herstarten", async () => {
    await api("/api/power", { what: "restart" });
    waitForServer("Server herstart", "Even geduld. Deze pagina laadt vanzelf opnieuw zodra de server terug is.");
  }, "primary")],
  session.wake && ["clock", "Uitgesteld opstarten", startLater],
  ["power", "Uitschakelen", () => confirmDialog("Server uitschakelen", "Alle apps stoppen en de server gaat uit. Aanzetten kan alleen met de aan-knop op de server zelf.", "Uitschakelen", async () => {
    await api("/api/power", { what: "shutdown" });
    dialog("Server gaat uit", h("p", { class: "soft" }, "Je kunt deze pagina sluiten."));
  })],
]);
