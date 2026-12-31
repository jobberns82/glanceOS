// Gebruikers en shares, onder elkaar op één pagina.
import { h, api, attempt, button, iconButton, dialog, confirmDialog, formDialog, jobNote, installNote, every, pickFolder, toast, heading, line, text } from "../core.js";
import { logo } from "./apps.js";

export default async function accounts(page) {
  const people = h("div", { class: "lines" }), notes = h("div"), list = h("div", { class: "lines" });
  const post = async (body) => { await api("/api/users", body); await drawUsers(); };
  const add = button("Nieuwe share", () => editShare(data, null, drawShares), "", { symbol: "plus" });
  let data = null;
  page.append(heading("Gebruikers", {}, button("Nieuwe gebruiker", () => formDialog("Nieuwe gebruiker",
    [{ name: "name", label: "Gebruikersnaam" }, { name: "full", label: "Volledige naam" }, { name: "password", label: "Wachtwoord", type: "password" }], "Aanmaken", (v) => post({ action: "create", ...v })), "", { symbol: "plus" })),
    h("div", { class: "panel fill" }, h("section", {}, people), h("section", {}, h("h2", {}, "Shares", h("span", { class: "end" }, add)), notes, list)));

  async function drawUsers() {
    const { users, me, installed } = await api("/api/users");
    people.replaceChildren(...users.map((u) => line(logo({ name: u.name }), text(h("b", {}, u.name), [u.full, u.name === me ? "ingelogd" : "", u.samba ? "heeft een share-wachtwoord" : ""].filter(Boolean).join(", ")), h("span", { class: "ctl" },
      iconButton("edit", "Wijzigen", () => formDialog(u.name, [{ name: "full", label: "Volledige naam", value: u.full }, { name: "password", label: "Nieuw wachtwoord (leeg is niet wijzigen)", type: "password" }], "Opslaan",
        (v) => post({ action: "change", name: u.name, ...v }))),
      installed ? iconButton("key", "Share-wachtwoord instellen", () => sambaPassword(u.name, drawUsers)) : null,
      u.name === me ? null : iconButton("trash", "Verwijderen", () => formDialog(`${u.name} verwijderen`, [{ name: "home", label: "Ook de persoonlijke map en bestanden wissen", type: "checkbox" }], "Verwijderen",
        (v) => post({ action: "delete", name: u.name, home: v.home }), { intro: "Deze gebruiker kan dan niet meer inloggen en niet meer bij de shares.", kind: "danger" }))))));
  }
  async function drawShares() {
    data = await api("/api/shares");
    add.disabled = !data.installed;
    notes.replaceChildren(...[!data.installed ? installNote("Voor shares is Samba nodig.", "samba") : !data.visible ? installNote("Shares zijn niet zichtbaar in het netwerk.", "samba") : null, jobNote(data.job)].filter(Boolean));
    list.replaceChildren(...(data.shares.length ? data.shares.map((s) => line("folder", text(h("b", {}, s.name), [`\\\\${data.host}\\${s.name}`, s.path, [...s.write, ...s.read.map((u) => `${u} (lezen)`)].join(", ")].filter(Boolean).join(", ")), h("span", { class: "ctl" },
      iconButton("edit", "Wijzigen", () => editShare(data, s, drawShares)),
      iconButton("trash", "Verwijderen", () => confirmDialog(`Share ${s.name} verwijderen`, "Alleen de share verdwijnt. De bestanden blijven staan.", "Verwijderen",
        async () => { await api("/api/shares/delete", { name: s.name }); await drawShares(); })))))
      : [h("p", { class: "empty" }, "Nog geen shares")]));
  }
  await Promise.all([drawUsers(), drawShares()]);
  if (location.hash.startsWith("#/shares")) list.parentElement.scrollIntoView();
  every(page, 3000, async () => { if (!data.installed || !data.visible || data.job?.status === "bezig") await drawShares(); });
}

function sambaPassword(user, done) {
  formDialog(`Share-wachtwoord voor ${user}`, [{ name: "password", label: "Wachtwoord voor netwerkshares", type: "password" }], "Instellen",
    async (v) => { await api("/api/shares/password", { user, password: v.password }); toast("Wachtwoord ingesteld"); await done(); });
}

function rightsRows(data, share, changed) {
  const rights = {};
  const rows = data.users.map((user) => {
    const select = h("select", { class: "right-pick", "aria-label": user, onchange: changed }, [["", "geen toegang"], ["read", "lezen"], ["write", "lezen en schrijven"]].map(([v, t]) => h("option", { value: v }, t)));
    select.value = share?.write.includes(user) ? "write" : share?.read.includes(user) ? "read" : "";
    rights[user] = select;
    return h("div", { class: "line" }, text(user, data.samba.includes(user) ? "" : h("button", { type: "button", class: "link", onclick: () => sambaPassword(user, async () => { data.samba.push(user); }) }, "Share-wachtwoord instellen")), select);
  });
  const chosen = (kind) => Object.entries(rights).filter(([, s]) => s.value === kind).map(([u]) => u);
  return { rights, rows, chosen };
}

function manyShares(data, done) {
  let parent = "/mnt", taken = data.shares.map((s) => s.path), boxes = [];
  const where = h("span", { class: "grow soft mono cut" }), list = h("div", { class: "lines dense", style: "max-height:30vh;overflow:auto" });
  const { rows, chosen } = rightsRows(data, null, () => {});
  const own = h("input", { type: "checkbox", checked: true });
  const load = (next) => attempt(async () => {
    const info = await api(`/api/files?path=${encodeURIComponent(next)}`);
    parent = info.path;
    where.textContent = parent;
    boxes = [];
    list.replaceChildren(...info.entries.filter((e) => e.dir).map((e) => {
      const full = `${parent}/${e.name}`, tick = h("input", { type: "checkbox", disabled: taken.includes(full) });
      boxes.push([tick, full]);
      return h("label", { class: "line" }, tick, text(e.name), taken.includes(full) ? h("small", { class: "soft" }, "al gedeeld") : null);
    }));
    if (!boxes.length) list.replaceChildren(h("p", { class: "empty" }, "Geen mappen"));
  });
  const box = dialog("Meerdere mappen delen", h("div", { class: "stack" }, h("p", { class: "soft" }, "Elke gekozen map wordt een eigen share met de mapnaam als naam."),
    h("div", { class: "check" }, where, iconButton("folder", "Andere map kiezen", () => pickFolder(parent, load))), list,
    h("div", {}, h("h3", {}, "Toegang"), h("div", { class: "lines" }, rows)),
    h("label", { class: "check" }, own, "Eigenaar van lege of systeemmappen wijzigen naar schrijver")), [
    button("Annuleren", () => box.close()),
    button("Opslaan", async () => {
      const paths = boxes.filter(([b]) => b.checked).map(([, p]) => p);
      if (await attempt(async () => { await api("/api/shares/many", { paths, read: chosen("read"), write: chosen("write"), own: own.checked }); await done(); })) box.close();
    }, "primary")]);
  load(parent);
}

function editShare(data, share, done) {
  const name = h("input", { value: share?.name || "", readOnly: !!share });
  const path = h("input", { value: share?.path || "", placeholder: "/mnt/Media", onchange: () => check() });
  const about = h("div"), own = h("input", { type: "checkbox", checked: true });
  const { rows, chosen } = rightsRows(data, share, () => check());
  async function check() {
    if (!path.value) return about.replaceChildren();
    try {
      const info = await api("/api/shares/inspect", { path: path.value, write: chosen("write") });
      about.replaceChildren(h("div", { class: "note" }, info.warning || info.note || `Eigenaar: ${info.owner}`,
        info.warning ? h("label", { class: "check" }, own, "Eigenaar wijzigen naar schrijver (ook alles erin)") : null));
    } catch (error) { about.replaceChildren(h("div", { class: "note error" }, error.message)); }
  }
  const quick = share ? null : h("div", { class: "check" },
    h("button", { type: "button", class: "link", onclick: () => { box.close(); manyShares(data, done); } }, "Meerdere mappen tegelijk"),
    data.appdata && !data.shares.some((s) => s.path === data.appdata) ? h("button", { type: "button", class: "link", onclick: () => { name.value = "Appdata"; path.value = data.appdata; check(); } }, "Appdata delen") : null);
  const box = dialog(share ? `Share ${share.name}` : "Nieuwe share", h("div", { class: "stack" }, h("label", { class: "field" }, "Naam", name),
    h("div", { class: "field" }, "Map", h("div", { class: "host" }, path, iconButton("folder", "Map kiezen", () => pickFolder(path.value, (p) => { path.value = p; if (!name.value) name.value = p.split("/").pop(); check(); })))),
    quick, h("div", {}, h("h3", {}, "Toegang"), h("div", { class: "lines" }, rows)), about), [
    button("Annuleren", () => box.close()),
    button("Opslaan", async () => {
      if (await attempt(async () => { await api("/api/shares", { name: name.value, path: path.value, read: chosen("read"), write: chosen("write"), own: own.checked, new: !share }); await done(); })) box.close();
    }, "primary")]);
  check();
}
