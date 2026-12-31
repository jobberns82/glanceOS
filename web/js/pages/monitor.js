// Monitor: live metingen, containers en taakbeheer; per onderdeel een eigen pagina met grafieken.
import { h, api, attempt, bits, button, bytes, dialog, every, facts, heading, iconButton, number as num, percent as pct, segment, sheet, state } from "../core.js";
import { chart, figure, flow, FORMAT } from "../chart.js";

const rate = FORMAT.rate;
const speed = (mbit) => (mbit >= 1000 ? `${num(mbit / 1000, 1)} Gbit/s` : `${num(mbit)} Mbit/s`);
const CHIP = { k10temp: "Processor", coretemp: "Processor", zenpower: "Processor", cpu_thermal: "Processor", amdgpu: "GPU", nouveau: "GPU", nvidia: "GPU", nvme: "NVMe", acpitz: "Moederbord" };
const PLAIN = ["Composite", "temp1", "edge", "Package id 0", "Tctl"];
const sensorName = (t) => { const chip = CHIP[t.chip] || t.chip; return PLAIN.includes(t.label) ? chip : `${chip} ${t.label}`; };
let chosen = "5m";                                                 // de gekozen periode blijft bij het doorklikken

// De kop met tabbladen, dezelfde als op het dashboard.
let known = [];                                                     // van de vorige keer, zodat een ander tabblad niet leeg begint
function top(page, tab, session) {
  const box = h("div", { class: "facts" });
  const show = (now) => { known = [["Netwerkadres", now.info.address], ["Aan sinds", ago(now.uptime)], ["Docker", now.info.docker], ["glanceOS", now.info.version]]; paint(); };
  const paint = () => box.replaceChildren(...facts(known).children);
  paint();
  page.append(heading("Monitor"), h("section", { class: "panel hd" }, h("h2", { class: "cut" }, session.host), box,
    h("nav", { class: "tabs", "aria-label": "Monitor" }, [["monitor", "Overzicht"], ["monitor/taken", "Taakbeheer"]].map(([id, label]) => h("a", { href: `#/${id}`, "aria-current": id === tab ? "page" : null }, label))), h("div")));
  return show;
}
const ago = (seconds) => { const d = Math.floor(seconds / 86400), u = Math.floor(seconds / 3600) % 24, m = Math.floor(seconds / 60) % 60; return d ? `${d} d ${u} u` : u ? `${u} u ${m} min` : `${m} min`; };

// --- Overzicht ---

function measured(now) {
  const s = now.spark || {}, { cpu, mem, net, disk } = now, hot = now.temps.filter((t) => t.value != null);
  const list = [
    { href: "#/monitor/cpu", title: "Processor", aside: `${cpu.count} threads`, values: [cpu.total], format: pct, lines: [s.cpu || []], max: 100,
      details: [cpu.freq ? FORMAT.mhz(cpu.freq) : null, cpu.temp != null ? FORMAT.temp(cpu.temp) : null, `iowait ${pct(cpu.iowait)}`, `belasting ${FORMAT.load(cpu.load[0])}`] },
    { href: "#/monitor/mem", title: "Geheugen", aside: bytes(mem.total), values: [mem.percent], format: pct, lines: [s["mem.pct"] || []], max: 100,
      details: [`${bytes(mem.used)} in gebruik`, `cache ${bytes(mem.cached)}`, mem.swap_total ? `swap ${bytes(mem.swap_used)}` : null] },
    { href: "#/monitor/net", title: "Netwerk", aside: `${net.interfaces.length} ${net.interfaces.length === 1 ? "kaart" : "kaarten"}`, names: ["omlaag", "omhoog"], values: [net.down, net.up], format: bits, lines: [s["net.down"] || [], s["net.up"] || []],
      details: net.interfaces.slice(0, 3).map((i) => `${i.name}${i.speed ? ` ${speed(i.speed)}` : ""}`) },
    { href: "#/monitor/schijf", title: "Schijfsnelheid", aside: `${disk.devices.length} ${disk.devices.length === 1 ? "schijf" : "schijven"}`, names: ["lezen", "schrijven"], values: [disk.read, disk.write], format: rate, lines: [s["disk.read"] || [], s["disk.write"] || []],
      details: disk.devices.slice().sort((a, b) => b.busy - a.busy).slice(0, 3).map((d) => `${d.name} ${pct(d.busy)} bezet`) },
  ];
  if (hot.length) {
    // Per soort sensor de hoogste waarde, zonder de processor (die staat al groot in beeld).
    const hottest = new Map();
    for (const t of hot) { const name = CHIP[t.chip] || t.chip; if (name !== "Processor" && !(hottest.get(name) >= t.value)) hottest.set(name, t.value); }
    list.push({ href: "#/monitor/temp", title: "Temperatuur", aside: `${hot.length} ${hot.length === 1 ? "sensor" : "sensoren"}`, values: [cpu.temp != null ? cpu.temp : Math.max(...hot.map((t) => t.value))], format: FORMAT.temp, lines: [s["cpu.temp"] || []],
      details: [...hottest].slice(0, 3).map(([name, value]) => `${name} ${FORMAT.temp(value)}`) });
  }
  now.gpus.forEach((g) => list.push({ href: "#/monitor/gpu", title: now.gpus.length > 1 ? `GPU ${g.index + 1}` : "GPU", aside: g.name, values: [g.busy ?? null], format: pct, lines: [s[`gpu.${g.index}.busy`] || []], max: 100,
    details: [g.vram_total ? `${bytes(g.vram_used)} vram` : null, g.temp != null ? FORMAT.temp(g.temp) : null, g.power != null ? FORMAT.watt(g.power) : null] }));
  return list;
}

// Een meting blijft staan en beweegt naar de nieuwe stand: getal, bijzonderheden en de lopende lijn.
function live(first) {
  const aside = h("span", { class: "end cut" }), details = h("div", { class: "more cut" });
  const line = flow(first.lines.length, { max: first.max }), value = figure(first.names || [null]);
  return {
    el: h("a", { class: "panel", href: first.href, "data-meting": first.title }, h("h2", {}, first.title, aside), value.el, details, line.el),
    set(t) {
      aside.textContent = t.aside;
      value.set(t.values, t.format);
      details.textContent = t.details.filter(Boolean).join(", ");
      line.update(t.lines);
    },
  };
}

// Klikbare koppen voor de volgorde; order zet een lijst op die volgorde.
function sorter(kind, now, redraw, columns) {
  const row = h("div", { class: `tb th ${kind}`, role: "row" });
  const draw = () => row.replaceChildren(...columns.map(([key, label, hide]) => (key ? h("button", { type: "button", class: hide ? "phone-off cut" : "cut", "aria-sort": now.key === key ? (now.dir > 0 ? "ascending" : "descending") : null, onclick: () => {
    if (now.key === key) now.dir *= -1; else { now.key = key; now.dir = key === "name" || key === "user" ? 1 : -1; }
    draw();
    redraw();
  } }, label + (now.key === key ? (now.dir > 0 ? " ↑" : " ↓") : "")) : h("span"))));
  draw();
  return row;
}
const order = (list, now) => list.slice().sort((a, b) => {
  const x = a[now.key], y = b[now.key];
  return (typeof x === "string" ? x.localeCompare(y) : x - y) * now.dir || b.mem - a.mem || a.name.localeCompare(b.name);  // gelijk: meeste geheugen eerst
});

function stateOf(c) {
  if (c.state === "restarting") return ["fout", "herstart steeds"];
  if (c.health === "niet gezond") return ["deels", "niet gezond"];
  if (c.state === "running") return ["aan", c.restarts > 2 ? `${c.restarts}× herstart` : ""];
  return ["uit", c.state === "paused" ? "gepauzeerd" : "gestopt"];
}
const COLUMNS = [["cpu", pct], ["mem", bytes], ["net", bits, true], ["read", rate, true], ["write", rate, true]];
// Een container blijft staan; alleen de getallen veranderen.
function containerRow(first) {
  const mark = h("span", { class: "state" }, first.name), note = h("small", { class: "soft" }), cells = COLUMNS.map(([, , hide]) => h("span", { class: hide ? "phone-off" : "" }));
  mark.append(note);
  return {
    el: h("a", { class: "tb containers", href: `#/monitor/container/${encodeURIComponent(first.name)}`, title: first.image }, mark, cells),
    set(c) {
      const [kind, words] = stateOf(c);
      mark.className = `state ${kind}`;
      note.textContent = words;
      COLUMNS.forEach(([key, format], i) => { cells[i].textContent = c.state === "running" ? format(c[key]) : "–"; });
    },
  };
}

function overview(page, session) {
  const show = top(page, "monitor", session);
  const grid = h("div", { class: "half live" }), about = h("div", { class: "kv server" }), rows = h("div"), count = h("span", { class: "end soft" }), none = h("p", { class: "empty", hidden: true });
  const now = { key: "cpu", dir: -1 }, made = new Map();
  let containers = [], docker = true, shown = [], drawn = "";
  const draw = () => {
    const running = containers.filter((c) => c.state === "running").length;
    count.textContent = containers.length ? `${running} actief${containers.length > running ? `, ${containers.length - running} gestopt` : ""}` : "";
    for (const name of made.keys()) if (!containers.some((c) => c.name === name)) made.delete(name);
    const wanted = order(containers, now).map((c) => {
      if (!made.has(c.name)) made.set(c.name, containerRow(c));
      made.get(c.name).set(c);
      return made.get(c.name).el;
    });
    for (const el of [...rows.children]) if (!wanted.includes(el)) el.remove();
    wanted.forEach((el, i) => { if (rows.children[i] !== el) rows.insertBefore(el, rows.children[i] || null); });
    head.hidden = !containers.length;
    none.hidden = !!containers.length;
    none.textContent = docker ? "Er zijn geen containers" : "Docker antwoordt niet";
  };
  const head = sorter("containers", now, draw, [["name", "Naam"], ["cpu", "Processor"], ["mem", "Geheugen"], ["net", "Netwerk", true], ["read", "Lezen", true], ["write", "Schrijven", true]]);
  page.append(grid, h("section", { class: "panel" }, h("h2", {}, "Containers", count), head, rows, none), h("section", { class: "panel" }, h("h2", {}, "Server"), about));

  async function load() {
    const data = await api("/api/monitor"), i = data.info;
    show(data);
    about.replaceChildren(...facts([["Naam", i.host], ["Systeem", i.system], ["Kernel", i.kernel], ["Processor", i.cpu.replace(/\((R|TM)\)/gi, "").replace(/\s+/g, " ").trim()], ["Moederbord", i.board || i.product], ["BIOS", i.bios.replace(/(\d\d)\/(\d\d)\/(\d{4})/, "$2-$1-$3")]]).children);
    const wanted = measured(data), form = JSON.stringify(wanted.map((t) => [t.title, t.values.length, t.lines.length]));
    if (form !== drawn) {                                          // alleen bij andere hardware opnieuw opbouwen
      drawn = form;
      shown = wanted.map(live);
      grid.replaceChildren(...shown.map((t) => t.el));
    }
    wanted.forEach((t, k) => shown[k].set(t));
    containers = data.containers || [];
    docker = data.docker !== false;
    draw();
  }
  every(page, 5000, load);
  return load();
}

// --- Taakbeheer ---

async function tasks(page, session) {
  let processes = [];
  const now = { key: "cpu", dir: -1 }, body = h("div");
  const filter = h("input", { type: "search", class: "right-pick", placeholder: "Taak zoeken", "aria-label": "Taak zoeken", oninput: () => draw() });
  const count = h("span", { class: "soft" });
  const show = top(page, "monitor/taken", session);
  page.append(h("section", { class: "panel fill" }, h("h2", {}, "Taken", count, h("span", { class: "end" }, filter)),
    sorter("processes", now, () => draw(), [["name", "Naam"], ["user", "Gebruiker", true], ["cpu", "Processor"], ["mem", "Geheugen"], ["pid", "PID", true], [null]]), body));
  function draw() {
    const words = filter.value.trim().toLowerCase();
    const found = processes.filter((p) => !words || `${p.name} ${p.user} ${p.pid} ${p.cmd}`.toLowerCase().includes(words));
    count.textContent = found.length;
    body.replaceChildren(...order(found, now).map((p) => h("div", { class: "tb processes", title: p.cmd }, h("span", {}, p.name), h("span", { class: "soft phone-off" }, p.user), h("span", {}, pct(p.cpu)), h("span", {}, bytes(p.mem)), h("span", { class: "soft phone-off" }, String(p.pid)),
      iconButton("stop", `${p.name} beëindigen`, () => stopProcess(p)))));
    if (!found.length) body.replaceChildren(h("p", { class: "empty" }, "Geen taken gevonden"));
  }
  const load = async () => { processes = (await api("/api/monitor/processes")).processes; draw(); };
  every(page, 5000, load);
  api("/api/monitor").then(show, () => {});
  await load();
}

function stopProcess(p) {
  const hard = h("input", { type: "checkbox" });
  const box = dialog(`${p.name} beëindigen`, h("div", { class: "stack" }, h("p", { class: "soft" }, "Niet opgeslagen werk van dit programma kan verloren gaan."),
    p.system ? h("p", { class: "warn" }, "Dit hoort bij het systeem of bij een container. Beëindigen kan de server of een app verstoren.") : null,
    h("label", { class: "check" }, hard, "Geforceerd, zonder tijd om op te ruimen")), [
    button("Annuleren", () => box.close()),
    button("Beëindigen", async () => { if (await attempt(() => api("/api/monitor/stop", { pid: p.pid, start: p.start, hard: hard.checked }), "Verzonden")) box.close(); }, "danger"),
  ]);
}

// --- Pagina per onderdeel ---

const gauge = (key, title, unit, extra = {}) => ({ title, unit, lines: [{ key, label: title }], ...extra });

const SPECS = {
  cpu: (now) => ({
    title: "Processor", prefix: "cpu",
    sections: [
      { charts: [gauge("cpu", "Totaal", "pct", { max: 100 })], wide: true },
      { charts: [gauge("cpu.user", "Gebruiker", "pct", { max: 100 }), gauge("cpu.system", "Systeem", "pct", { max: 100 }), gauge("cpu.iowait", "Iowait", "pct", { max: 100 }),
        gauge("cpu.load", "Belasting (1 min)", "load"), now.cpu.freq ? gauge("cpu.freq", "Frequentie", "mhz") : null, now.cpu.temp != null ? gauge("cpu.temp", "Temperatuur", "temp") : null] },
      { title: "Per kern", cores: true, charts: now.cpu.cores.map((_, i) => gauge(`cpu.core.${i}`, `Kern ${i + 1}`, "pct", { max: 100, size: "small" })) },
    ],
  }),
  mem: (now) => ({
    title: "Geheugen", prefix: "mem,swap",
    facts: (n) => [["Totaal", bytes(n.mem.total)], ["In gebruik", bytes(n.mem.used)], ["Beschikbaar", bytes(n.mem.available)], ["Cache", bytes(n.mem.cached)], ["Buffers", bytes(n.mem.buffers)],
      ["Swap", n.mem.swap_total ? `${bytes(n.mem.swap_used)} van ${bytes(n.mem.swap_total)}` : "Geen"]],
    sections: [{ charts: [gauge("mem", "In gebruik", "bytes", { max: now.mem.total }), now.mem.swap_total ? gauge("swap", "Swap", "bytes", { max: now.mem.swap_total }) : null], wide: true }],
  }),
  net: (now) => ({
    title: "Netwerk", prefix: "net.",
    sections: [{ charts: [{ title: "Totaal", unit: "bits", lines: [{ key: "net.down", label: "↓" }, { key: "net.up", label: "↑" }] }], wide: true },
      { title: "Per kaart", charts: now.net.interfaces.map((i) => ({ title: i.speed ? `${i.name}, ${speed(i.speed)}` : i.name, unit: "bits", lines: [{ key: `net.${i.name}.down`, label: "↓" }, { key: `net.${i.name}.up`, label: "↑" }] })) }],
  }),
  schijf: (now) => ({
    title: "Schijfsnelheid", prefix: "disk.",
    sections: [{ charts: [{ title: "Totaal", unit: "rate", lines: [{ key: "disk.read", label: "Lezen" }, { key: "disk.write", label: "Schrijven" }] }], wide: true },
      ...now.disk.devices.map((d) => ({ title: d.name, charts: [{ title: "Lezen en schrijven", unit: "rate", lines: [{ key: `disk.${d.name}.read`, label: "Lezen" }, { key: `disk.${d.name}.write`, label: "Schrijven" }] },
        gauge(`disk.${d.name}.busy`, "Bezet", "pct", { max: 100 })] }))],
  }),
  temp: (now) => ({
    title: "Temperatuur", prefix: "temp.,fan.",
    sections: [{ charts: now.temps.map((t) => gauge(t.key, sensorName(t), "temp")) }, now.fans.length ? { title: "Ventilatoren", charts: now.fans.map((f) => gauge(f.key, `${CHIP[f.chip] || f.chip} ${f.label}`, "rpm")) } : null],
  }),
  gpu: (now) => ({
    title: "GPU", prefix: "gpu.",
    sections: now.gpus.map((g) => ({ title: now.gpus.length > 1 ? `GPU ${g.index + 1}, ${g.name}` : g.name, charts: [
      g.busy != null ? gauge(`gpu.${g.index}.busy`, "Belasting", "pct", { max: 100 }) : null,
      g.vram_total ? gauge(`gpu.${g.index}.vram`, "Videogeheugen", "bytes", { max: g.vram_total }) : null,
      g.temp != null ? gauge(`gpu.${g.index}.temp`, "Temperatuur", "temp") : null,
      g.power != null ? gauge(`gpu.${g.index}.power`, "Verbruik", "watt") : null,
      g.clock ? gauge(`gpu.${g.index}.clock`, "Kloksnelheid", "mhz") : null] })),
  }),
};

function containerSpec(now, name) {
  const find = (n) => (n.containers || []).find((x) => x.name === name), c = find(now);
  return c && {
    title: name, prefix: `ct.${name}.`,
    facts: (n) => { const x = find(n) || c; return [["Status", x.status], ["Gezondheid", x.health], ["Herstarts", String(x.restarts)], ["App", x.project], ["Dienst", x.service], ["Image", x.image]]; },
    sections: [{ charts: [gauge(`ct.${name}.cpu`, "Processor", "pct"), gauge(`ct.${name}.mem`, "Geheugen", "bytes"),
      { title: "Netwerk", unit: "bits", lines: [{ key: `ct.${name}.rx`, label: "↓" }, { key: `ct.${name}.tx`, label: "↑" }] },
      { title: "Schijf", unit: "rate", lines: [{ key: `ct.${name}.read`, label: "Lezen" }, { key: `ct.${name}.write`, label: "Schrijven" }] }] }],
  };
}

async function detail(page, id, name) {
  const now = await api("/api/monitor"), spec = id === "container" ? containerSpec(now, name) : SPECS[id]?.(now);
  if (!spec) { location.hash = "#/monitor"; return; }
  const built = [], content = [], about = spec.facts ? h("div", { class: "kv server" }) : null;
  if (about) content.push(h("section", { class: "panel" }, about));
  const describe = (n) => about?.replaceChildren(...facts(spec.facts(n)).children);
  for (const section of spec.sections.filter(Boolean)) {
    const charts = section.charts.filter(Boolean).map((c) => { const made = chart({ ...c, size: section.wide ? "tall" : c.size }); built.push(made); return made.el; });
    if (!charts.length) continue;
    if (section.title) content.push(h("h2", {}, section.title));
    content.push(h("div", { class: `charts${section.cores ? " cores" : ""}` }, charts));
  }
  if (!built.length) content.push(sheet(h("p", { class: "empty" }, "Hier is niets te meten")));
  let last = null;
  const paint = () => { if (last) built.forEach((c) => c.update(last.series, chosen, last.ranges)); };
  page.append(heading(spec.title, { trail: [["Monitor", "#/monitor"], [spec.title]] },
    segment("Periode", [["5m", "5 min"], ["1u", "1 uur"], ["24u", "24 uur"]], chosen, (value) => { chosen = value; paint(); })), ...content);
  describe(now);
  const refresh = async () => {
    last = await api(`/api/monitor/history?prefix=${encodeURIComponent(spec.prefix)}`);
    paint();
    if (about) describe(await api("/api/monitor"));
  };
  await refresh();
  every(page, 5000, refresh);
}

export default function monitor(page, [id, name], session) {
  if (!id) return overview(page, session);
  if (id === "taken") return tasks(page, session);
  return detail(page, id, name);
}
