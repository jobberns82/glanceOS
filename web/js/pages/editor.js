// App toevoegen en bewerken: de compose staat bovenaan en is de baas, het formulier eronder volgt.
import { h, api, attempt, button, icon, heading, jobNote, every, toast, toggle } from "../core.js";
import { logo, more } from "./apps.js";
import { createSync } from "./compose-sync.js";
import { createForm, EMPTY } from "./compose-form.js";

export default async function editor(page, [name]) {
  const existing = name ? await api(`/api/apps/${name}`) : null;
  const app = existing || { name: "", title: "", url: "", text: "", logo: 0, auto: false };
  let logoData = "";
  const field = (label, input) => h("label", { class: "field" }, label, input);
  const slug = h("input", { name: "name", value: app.name, readOnly: !!existing, placeholder: "bijv. jellyfin", autocomplete: "off", spellcheck: "false" });
  const title = h("input", { name: "title", value: app.title, placeholder: app.name || "Zelf te kiezen", autocomplete: "off" });
  const url = h("input", { name: "url", value: app.url, placeholder: "Automatisch", autocomplete: "off", spellcheck: "false" });
  const file = h("input", { type: "file", accept: "image/*" });
  const face = h("button", { type: "button", class: "face-pick", title: "Logo kiezen (hooguit 3 MB)", onclick: () => file.click() });
  const showLogo = (picture) => face.replaceChildren(picture || icon("image"), h("span", { class: "cut" }, picture ? "Ander logo" : "Logo kiezen"));
  showLogo(app.logo ? logo(app) : null);
  file.addEventListener("change", () => {
    const chosen = file.files[0];
    if (!chosen) return;
    if (chosen.size > 3 * 1024 * 1024) return toast("Het logo is groter dan 3 MB", "error");
    const reader = new FileReader();
    reader.onload = () => { logoData = reader.result; showLogo(h("img", { class: "logo", src: logoData, alt: "" })); };
    reader.readAsDataURL(chosen);
  });
  const auto = toggle("Automatisch bijwerken", app.auto);

  const compose = h("textarea", { class: "code", name: "compose", "aria-label": "Compose", spellcheck: "false", autocapitalize: "off", autocomplete: "off", placeholder: "Plak hier een docker-compose.yml, of sleep het bestand hierheen", value: app.text });
  const problem = h("div", { class: "note", role: "status", hidden: true });
  const box = h("div", {}, h("p", { class: "empty" }, EMPTY)), notes = h("div");
  const sync = createSync({
    text: compose, isNew: !existing,
    onForm: (data) => form.render(data),
    onProblem: (message) => {
      problem.hidden = !message;
      problem.textContent = message ? `${message}. Het formulier toont de laatste geldige stand.` : "";
      form.lock(!!message);
    },
    onName: (suggestion) => { if (!existing && !slug.value) slug.value = suggestion; },
  });
  const form = createForm(box, sync);
  compose.addEventListener("input", () => sync.typed());
  // Een yaml-bestand in het veld slepen vervangt de tekst, net als plakken.
  const over = (on) => compose.classList.toggle("dropping", on);
  compose.addEventListener("dragover", (e) => { if (e.dataTransfer?.types.includes("Files")) { e.preventDefault(); over(true); } });
  compose.addEventListener("dragleave", () => over(false));
  compose.addEventListener("drop", async (e) => {
    const dropped = e.dataTransfer?.files?.[0];
    if (!dropped) return;
    e.preventDefault();
    over(false);
    if (dropped.size > 1024 * 1024) return toast("Dit bestand is te groot voor een compose", "error");
    const content = await dropped.text();
    if (content.includes("\0")) return toast("Dit is geen tekstbestand", "error");
    compose.value = content;
    sync.typed();
  });

  const error = h("p", { role: "alert" });
  const save = button(existing ? "Opslaan" : "Installeren", async () => {
    error.textContent = "";
    try {
      await sync.settled();
      await api("/api/apps", { name: slug.value.trim(), title: title.value, url: url.value, auto: auto.getAttribute("aria-checked") === "true", logo: logoData, text: compose.value, new: !existing });
      location.hash = "#/apps";
    } catch (e) {
      error.textContent = e.message;
      form.mark((e.data?.missing || []).map((m) => m.name));
    }
  }, "primary");

  const label = existing ? app.title || app.name : "App toevoegen";
  let current = null;
  const options = existing ? h("button", { type: "button", class: "sq", title: "Meer", "aria-label": "Meer", "aria-haspopup": "menu", disabled: true, onclick: () => current && more(options, current, true) }, icon("dots")) : null;
  page.append(heading(label, { trail: [["Apps", "#/apps"], [label]] }, options),
    h("section", { class: "panel compose" }, h("h2", {}, "Compose"), notes, compose, problem),
    h("section", { class: "panel" }, h("h2", {}, "Formulier", h("span", { class: "end check soft" }, "Automatisch bijwerken", auto)),
      h("div", { class: "frm" }, field("Naam", slug), field("Weergavenaam", title), field("Link", url), h("div", { class: "field" }, "Logo", face, file)), box),
    h("div", { class: "bar" }, error, h("a", { class: "btn", href: "#/apps" }, "Annuleren"), save));

  if (existing) {
    const refresh = async () => {
      const data = await api("/api/apps");
      current = data.apps.find((a) => a.name === name) || null;
      options.disabled = !current;                                   // pas te gebruiken als het menu iets kan
      const job = data.jobs[`app:${name}`];
      if (job) notes.replaceChildren(jobNote(job) || "");
    };
    attempt(refresh);
    every(page, 3000, refresh);
  }
  sync.typed(true);
}
