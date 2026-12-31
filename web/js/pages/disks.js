// Schijven: elke schijf een regel; alles verder op de pagina van die schijf.
import { h, api, attempt, button, dialog, confirmDialog, every, bytes, facts, installNote, jobNote, line, number, state, text, toast, heading, sheet } from "../core.js";

// De naam waaronder een schijf herkend wordt: waar hij aangekoppeld is, anders het model.
const title = (d) => (d.system ? "Systeem" : d.mounts.map((m) => m.split("/").pop()).join(", ") || d.model);
const KINDS = { nvme: "NVMe", sata: "SATA", ata: "SATA", usb: "USB", sas: "SAS", mmc: "Geheugenkaart" };

export default async function disks(page, [name]) {
  return name ? detail(page, name) : overview(page);
}

async function overview(page) {
  const notes = h("div"), list = h("div", { class: "lines drives" });
  page.append(heading("Schijven"), sheet(notes, list));
  let shown = "";
  const draw = async () => {
    const data = await api("/api/disks"), signature = JSON.stringify(data);
    if (signature === shown) return;
    shown = signature;
    notes.replaceChildren(...[!data.smart && installNote("De gezondheid van schijven lezen kan met SMART.", "smart"),
      jobNote(data.job, async () => { await api("/api/jobs/clear", { key: "schijf" }); shown = ""; await draw(); })].filter(Boolean));
    list.replaceChildren(...data.disks.map((d) => {
      const used = d.parts.reduce((sum, p) => sum + p.used, 0), size = d.parts.reduce((sum, p) => sum + p.fssize, 0);
      const about = [title(d) === d.model ? "" : d.model, KINDS[d.transport], bytes(d.size), d.temperature ? `${d.temperature} °C` : ""].filter(Boolean).join(", ");
      const el = line("disk", text(h("b", {}, title(d)), about),
        d.health === null ? h("span", { class: "health phone-off" }) : h("span", { class: `health${d.health ? " phone-off" : ""}` }, state(d.health ? "aan" : "fout", d.health ? "Gezond" : "SMART-probleem")),
        h("span", { class: "track" }, size ? h("i", { style: `transform:scaleX(${used / size})` }) : null), h("span", { class: "value" }, size ? `${bytes(used)} van ${bytes(size)}` : d.system || d.mounts.length ? "" : "Niet aangekoppeld"));
      const link = h("a", { class: "line", href: `#/schijven/${d.name}` });
      link.append(...el.childNodes);
      return link;
    }));
  };
  await draw();
  every(page, 5000, draw);
}

async function detail(page, name) {
  const notes = h("div"), body = h("div");
  const { disk } = await api(`/api/disks/${name}`);
  page.append(heading(title(disk), { trail: [["Schijven", "#/schijven"], [title(disk)]] }), sheet(notes, body));
  let busy = false;
  const part = (heading, ...content) => h("section", {}, h("h2", {}, heading), content);
  const draw = async () => {
    const data = await api(`/api/disks/${name}`), d = data.disk, s = data.smart;
    notes.replaceChildren(jobNote(data.job, async () => { await api("/api/jobs/clear", { key: "schijf" }); await draw(); }) || "");
    busy = data.job?.status === "bezig";
    const start = async (path, payload) => { await api(path, payload); setTimeout(() => attempt(draw), 700); };
    const partition = (p) => {
      const mount = p.mounts[0];
      const files = p.files === undefined ? "" : p.known ? `${number(p.files)}${p.files >= 100000 ? "+" : ""} bestanden` : "inhoud onbekend";
      const el = line("folder", text(h("b", {}, p.label || p.name), [p.fstype || "geen bestandssysteem", bytes(p.size), mount, p.used ? `${bytes(p.used)} in gebruik` : "", files].filter(Boolean).join(", ")), h("span", { class: "ctl" },
        mount ? h("a", { class: "btn", href: `#/bestanden/${encodeURIComponent(mount)}` }, "Inhoud") : null,
        !d.system && mount ? [button("Als appdata gebruiken", () => appdata(mount, draw)), button("Afkoppelen", () => unmount(mount, data.users, start))] : null,
        !d.system && !mount && p.fstype ? button("Aankoppelen", () => mountDialog(p, start), "primary") : null));
      el.classList.add("tall");
      return el;
    };
    const users = [data.users.appdata && "appdata", ...data.users.apps, ...data.users.shares].filter(Boolean).join(", ");
    body.replaceChildren(...[
      part("Schijf", facts([["Model", d.model], ["Serienummer", d.serial || "Onbekend"], ["Grootte", bytes(d.size)], ["Apparaat", d.path], ["Aansluiting", KINDS[d.transport] || "Onbekend"], ["Gebruikt door", users || "Niets"]], "kv server")),
      part("Partities", h("div", { class: "lines" }, d.parts.length ? d.parts.map(partition) : h("p", { class: "soft" }, "Geen partities"))),
      part("Gezondheid", !s.beschikbaar ? installNote("De gezondheid lezen kan met SMART.", "smart")
        : s.slaapt ? h("p", { class: "soft" }, "De schijf slaapt. SMART wordt gelezen zodra hij weer actief is.")
        : !s.ondersteund ? h("p", { class: "soft" }, "Deze schijf geeft geen SMART-gegevens.")
        : facts([["Oordeel", s.goed ? state("aan", "Gezond") : state("fout", "Probleem gemeld")], ["Temperatuur", s.temperatuur ? `${s.temperatuur} °C` : ""], ["Draaiuren", s.uren ? number(s.uren) : ""],
          ...s.kenmerken.map((k) => [k.naam, String(k.waarde)])], "kv server")),
      sleep(d, data.sleep, draw),
      d.system ? null : part("Formatteren en partitioneren", d.refuse ? h("p", { class: "soft" }, d.refuse) : !d.code ? h("p", { class: "soft" }, "Er wordt nu aan een schijf gewerkt.")
        : line("trash", text("Schijf leegmaken", "Wist alles en maakt nieuwe partities"), button("Formatteren…", () => format(d, start), "danger")))].filter(Boolean));
  };
  await draw();
  every(page, 2000, async () => { if (busy) await draw(); });
}

// Slaapstand: alleen voor draaiende schijven die dit laten instellen.
function sleep(d, now, draw) {
  if (!now?.mogelijk) return null;
  const label = (m) => (m === 0 ? "Uit" : m === 60 ? "Na 1 uur" : `Na ${m} minuten`);
  const pick = now.geinstalleerd && h("select", { class: "right-pick", "aria-label": "Slapen na" }, now.opties.map((m) => h("option", { value: m }, label(m))));
  if (pick) {
    pick.value = now.minuten;
    pick.onchange = () => attempt(async () => { await api("/api/disks/sleep", { device: d.path, minutes: Number(pick.value) }); await draw(); }, "Opgeslagen");
  }
  const row = pick && line("moon", text("Schijf laten slapen", `Nu ${now.nu}. Een app of share die vaak leest houdt de schijf wakker.`), h("span", { class: "ctl" }, pick));
  row?.classList.add("tall");
  return h("section", {}, h("h2", {}, "Slaapstand"), row || installNote("Voor de slaapstand is hdparm nodig.", "hdparm"));
}

function mountDialog(part, start) {
  const name = h("input", { value: part.suggest || "", "aria-label": "Naam" });
  const journal = h("input", { type: "checkbox" });
  const box = dialog("Aankoppelen", h("div", { class: "stack" },
    h("label", { class: "field" }, "Aankoppelen als /mnt/…", name),
    h("p", { class: "soft" }, "Er wordt niets aan de bestanden of eigenaren veranderd."),
    part.fstype.startsWith("ext") ? h("label", { class: "check" }, journal, "Journaal bijwerken (alleen na niet netjes afkoppelen)") : null), [
    button("Annuleren", () => box.close()), button("Alleen-lezen", () => go(true)),
    button("Aankoppelen", () => go(false), "primary")]);
  async function go(readonly) {
    if (await attempt(() => start("/api/disks/mount", { device: part.path, name: name.value, readonly, journal: journal.checked }))) box.close();
  }
}

function unmount(mountpoint, users, start) {
  const used = [users.appdata && "de appdata", ...users.apps, ...users.shares].filter(Boolean);
  confirmDialog("Afkoppelen", used.length
    ? `${mountpoint} wordt gebruikt door ${used.join(", ")}. Alleen die apps worden gestopt, daarna wordt afgekoppeld. Er wordt niets geforceerd.`
    : `${mountpoint} wordt afgekoppeld.`, used.length ? "Apps stoppen en afkoppelen" : "Afkoppelen",
    () => start("/api/disks/unmount", { mountpoint, stop: used.length > 0 }), "primary");
}

async function appdata(mount, done) {
  const data = await api("/api/appdata");
  confirmDialog("Appdata-schijf wijzigen", `Er wordt niets verplaatst. Nieuwe apps gebruiken ${mount}. ${data.apps.length ? `Deze apps blijven op hun huidige plek: ${data.apps.join(", ")}.` : ""}`,
    "Wijzigen", async () => { await api("/api/appdata", { mount }); toast("Appdata-schijf gewijzigd"); await done(); }, "primary");
}

function format(d, start) {
  const rows = h("div", { class: "stack" });
  const parts = [];
  const addPart = () => {
    const label = h("input", { value: parts.length ? `Data ${parts.length + 1}` : "Data", maxlength: 16, "aria-label": "Label" });
    const gb = h("input", { type: "number", min: 0, placeholder: "rest", "aria-label": "Grootte in GB" });
    parts.push({ label, gb });
    rows.append(h("div", { class: "check" }, label, gb, h("span", { class: "soft" }, "GB")));
  };
  addPart();
  const code = h("input", { "aria-label": "Controletekens", autocomplete: "off" });
  const data = h("input", { type: "checkbox" });
  const erase = d.parts.length ? d.parts.map((p) => `${p.label || p.name} (${p.fstype || "onbekend"}, ${bytes(p.size)}, ${p.known ? `${p.files} bestanden, ${bytes(p.used)}` : "inhoud onbekend"})`).join("; ") : "geen partities";
  const box = dialog(`${d.model} formatteren`, h("div", { class: "stack" },
    facts([["Schijf", d.path], ["Model", d.model], ["Serienummer", d.serial || "onbekend"], ["Grootte", bytes(d.size)], ["Aangekoppeld", "nee"], ["Wordt gewist", erase], ["Nieuw", "GPT met ext4"]], "kv wrapped"),
    rows, h("button", { type: "button", class: "link", onclick: addPart }, "Partitie toevoegen"),
    d.data ? h("label", { class: "check" }, data, "Ik begrijp dat op deze schijf data staat en dat die definitief verdwijnt.") : null,
    h("label", { class: "field" }, d.serial ? "Typ de laatste vier tekens van het serienummer" : `Typ de tekens ${d.code}`, code)), [
    button("Annuleren", () => box.close()),
    button("Alles wissen en formatteren", async () => {
      const ok = await attempt(() => start("/api/disks/format", { device: d.path, code: code.value, data: data.checked, partitions: parts.map((p) => ({ label: p.label.value, gb: Number(p.gb.value || 0) })) }));
      if (ok) box.close();
    }, "danger")]);
}
