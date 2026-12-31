// Grafieken: lijnen die doorschuiven, het verloop van een dag en de schijven als ringen.
import { h, shape, bits, bytes, number, percent, clock, calm } from "./core.js";

export const FORMAT = {
  pct: percent, bytes, bits,
  rate: (n) => `${bytes(n)}/s`,
  temp: (n) => `${number(n)} °C`,
  mhz: (n) => (n >= 1000 ? `${number(n / 1000, 2)} GHz` : `${number(n)} MHz`),
  load: (n) => number(n, 2),
  watt: (n) => `${number(n, 1)} W`,
  rpm: (n) => `${number(n)} rpm`,
};

// Een rond maximum voor de as: 1, 2 of 5 keer een tiental.
export function nice(max) {
  if (!(max > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(max)), factor = max / power;
  return (factor <= 1 ? 1 : factor <= 2 ? 2 : factor <= 5 ? 5 : 10) * power;
}

// Laat een getal oplopen naar de nieuwe waarde.
export function count(el, value, format) {
  const from = el.shown ?? value;
  cancelAnimationFrame(el.frame);
  const last = () => { el.shown = value; el.textContent = format(value); };
  if (calm.matches || document.hidden || from === value) return last();
  const begin = performance.now();
  const step = (now) => {
    const t = Math.max(0, Math.min(1, (now - begin) / 600));
    if (t === 1) return last();
    el.shown = from + (value - from) * (1 - (1 - t) ** 3);
    el.textContent = format(el.shown);
    el.frame = requestAnimationFrame(step);
  };
  el.frame = requestAnimationFrame(step);
}

const W = 600;
// Punt i van n, rechts uitgelijnd: met weinig geschiedenis groeit de lijn van rechts naar links in beeld.
const place = (i, n, full) => ((full - n + i) / Math.max(full - 1, 1)) * W;

// Een vloeiende lijn door alle punten die nergens boven of onder de metingen uitschiet.
function curve(values, top, full, height) {
  const n = values.length, x = values.map((_, i) => place(i, n, full)), y = values.map((v) => height - 1 - (Math.min(v, top) / top) * (height - 3));
  const slope = y.slice(1).map((v, i) => v - y[i]);
  // Helling in elk punt: vlak bij een top of dal, anders het gemiddelde van beide kanten zonder te ver door te schieten.
  const tangent = y.map((_, i) => {
    if (i === 0 || i === n - 1) return slope[i ? i - 1 : 0];
    const [before, after] = [slope[i - 1], slope[i]];
    return before * after <= 0 ? 0 : Math.sign(before) * Math.min(3 * Math.abs(before), 3 * Math.abs(after), Math.abs(before + after) / 2);
  });
  const third = (x[1] - x[0]) / 3, at = (value) => value.toFixed(1);
  return y.map((v, i) => (i ? `C${at(x[i - 1] + third)} ${at(y[i - 1] + tangent[i - 1] / 3)} ${at(x[i] - third)} ${at(v - tangent[i] / 3)} ${at(x[i])} ${at(v)}` : `M${at(x[0])} ${at(v)}`)).join("");
}

// Een of twee lijnen met een verloop onder de eerste. Na elke meting schuift het beeld in precies de meettijd één stap op.
function lanes(n, height) {
  const area = shape("path", { class: "area" });
  const paths = Array.from({ length: n }, (_, i) => shape("path", { class: `ln c${i + 1}` }));
  const group = shape("g", {}, area, ...paths);
  let before = "";
  return {
    group,
    draw(lists, top, full, step = 0) {
      paths.forEach((path, i) => {
        const d = (lists[i]?.length || 0) > 1 ? curve(lists[i], top, full, height) : "";
        path.setAttribute("d", d);
        if (i === 0) area.setAttribute("d", d ? `${d}L${W} ${height}L${place(0, lists[0].length, full).toFixed(1)} ${height}Z` : "");
      });
      const now = JSON.stringify(lists.map((l) => l.slice(-6)));
      if (step && before && now !== before && !calm.matches) {
        group.getAnimations().forEach((a) => a.cancel());
        group.animate([{ transform: `translateX(${W / (full - 1)}px)` }, { transform: "none" }], { duration: step * 1000 });
      }
      before = now;
    },
  };
}
const canvas = (height, extra, ...children) => shape("svg", { viewBox: `0 0 ${W} ${height}`, preserveAspectRatio: "none", "aria-hidden": "true", ...extra }, ...children);

// Lopende lijn van de laatste vijf minuten.
export function flow(n, { max, full = 60 } = {}) {
  const lines = lanes(n, 96), crop = W / (full - 1);
  const el = canvas(96, { class: "flow", viewBox: `${crop} 0 ${W - crop} 96` }, ...[1, 48, 95].map((y) => shape("path", { class: "gl", d: `M0 ${y}H${W}` })), lines.group);
  return { el, update(lists) { lines.draw(lists, max || nice(Math.max(...lists.flat(), 0)), full, 5); } };
}

const AGO = { "5m": "5 min geleden", "1u": "1 uur geleden", "24u": "24 uur geleden" };
function moment(ms, range) {
  const date = new Date(ms);
  return range === "24u" ? date.toLocaleString("nl-NL", { weekday: "short", hour: "2-digit", minute: "2-digit" })
    : range === "5m" ? date.toLocaleTimeString("nl-NL") : clock(date);
}

// Grafiek met uitlezing. lines: [{ key, label }]. max: vaste bovengrens, anders een rond getal boven de hoogste waarde.
export function chart({ title, unit, lines, max, size = "" }) {
  const height = { small: 58, tall: 240 }[size] || 140, format = FORMAT[unit], two = lines.length > 1;
  let data = { series: {}, range: "5m", full: 60, step: 5, at: Date.now() };
  let hover = null;                                                // deel van de breedte, 0 tot 1
  const readout = h("div", { class: `readout${two ? "" : " one"}` });
  const moving = lanes(lines.length, height);
  const cursor = h("div", { class: "cursor", hidden: true }), top = h("span", { class: "top-mark" });
  const plot = h("div", { class: "plot", style: `height:${height / 16}rem` },
    canvas(height, {}, ...[0.25, 0.5, 0.75].map((f) => shape("path", { class: "gl", d: `M0 ${height * f}H${W}` })), moving.group), cursor, top);
  const from = h("span"), stats = h("div", { class: "stats" });
  const el = h("section", { class: "panel chart" }, h("h2", { class: "chart-head" }, title, readout), plot,
    size === "small" ? null : [h("div", { class: "scale" }, from, h("span", {}, "nu")), stats]);

  const values = (line) => data.series[line.key]?.[data.range] || [];
  // Uitlezing: bij aanwijzen de waarde op dat moment, anders de laatste.
  function read() {
    cursor.hidden = hover === null;
    if (hover !== null) cursor.style.left = `${hover * 100}%`;
    const at = hover === null ? data.full - 1 : Math.round(hover * (data.full - 1));
    readout.replaceChildren(...(hover === null ? [] : [h("span", { class: "time" }, moment(data.at - (data.full - 1 - at) * data.step * 1000, data.range))]),
      ...lines.map((line, i) => {
        const list = values(line), value = list[at - (data.full - list.length)];
        return h("span", { class: `c${i + 1}` }, two ? `${line.label} ` : "", value === undefined ? "–" : format(value));
      }));
  }
  function draw(slide) {
    const lists = lines.map(values), factor = unit === "bits" ? 8 : 1;   // ronde as in de getoonde eenheid
    const limit = max || nice(Math.max(...lists.flat(), 0) * 1.05 * factor) / factor;
    top.textContent = format(limit);
    moving.draw(lists, limit, data.full, slide ? data.step : 0);
    from.textContent = AGO[data.range];
    stats.replaceChildren(...lines.map((line, i) => {
      const list = lists[i];
      if (!list.length) return h("span");
      return h("span", {}, `${two ? `${line.label}: ` : ""}gemiddeld ${format(list.reduce((a, b) => a + b, 0) / list.length)}, hoogste ${format(Math.max(...list))}`);
    }));
    read();
  }
  const point = (event) => {
    const box = plot.getBoundingClientRect();
    hover = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
    read();
  };
  plot.addEventListener("pointermove", point);
  plot.addEventListener("pointerdown", point);
  plot.addEventListener("pointerleave", () => { hover = null; read(); });
  draw(false);
  return {
    el,
    update(series, range, ranges) {
      const same = range === data.range;
      data = { series, range, full: ranges[range].points, step: ranges[range].step, at: Date.now() };
      draw(same && range === "5m");
    },
  };
}

// Processor en geheugen van de laatste dag. Aanwijzen of de pijltjes lopen door de tijd.
const DAY = [["cpu", "Processor", "c1"], ["mem", "Geheugen", "c2"]];
export function dayChart() {
  const now = DAY.map(() => h("b", {}, "–"));
  const lines = lanes(2, 200), marks = h("div", { class: "hours", "aria-hidden": "true" });
  const cursor = h("span", { class: "cursor" }), pins = DAY.map(([, , kind]) => h("span", { class: `pin ${kind}` })), tip = h("div", { class: "tip" });
  const pointed = [cursor, ...pins, tip];
  const plot = h("div", { class: "day", tabindex: 0, role: "img", "aria-label": "Processor en geheugen in procenten. Pijltjes links en rechts lopen door de tijd." },
    [100, 50, 0].map((v) => h("span", { class: "y" , style: `top:${100 - v}%` }, `${v}%`)),
    canvas(200, {}, ...[1, 100, 199].map((y) => shape("path", { class: "gl", d: `M0 ${y}H${W}` })), lines.group), pointed);
  const wait = h("p", { class: "empty" }, "Het verloop verschijnt zodra er een paar minuten gemeten is");
  const el = h("div", { class: "viz" }, h("div", { class: "key" }, DAY.map(([, label, kind], i) => h("span", { class: kind }, label, now[i]))), plot, marks, wait);
  let data = null, at = null;

  const time = (i) => new Date(data.end - (data.cpu.length - 1 - i) * data.step * 1000);
  function point(i) {
    at = i === null ? null : Math.max(0, Math.min(data.cpu.length - 1, i));
    pointed.forEach((p) => { p.hidden = at === null; });
    if (at === null) return;
    const x = (100 * at) / (data.cpu.length - 1);
    cursor.style.left = `${x}%`;
    DAY.forEach(([key], k) => { pins[k].style.left = `${x}%`; pins[k].style.top = `${100 - data[key][at]}%`; });
    tip.style.left = x > 50 ? "auto" : `calc(${x}% + 14px)`;
    tip.style.right = x > 50 ? `calc(${100 - x}% + 14px)` : "auto";
    tip.replaceChildren(h("small", {}, clock(time(at))), ...DAY.map(([key, label, kind]) => h("div", { class: kind }, `${percent(data[key][at])} ${label.toLowerCase()}`)));
  }
  const nearest = (event) => { if (!data) return; const box = plot.getBoundingClientRect(); point(Math.round(((event.clientX - box.left) / box.width) * (data.cpu.length - 1))); };
  plot.addEventListener("pointermove", nearest);
  plot.addEventListener("pointerdown", nearest);
  plot.addEventListener("pointerleave", () => { if (data) point(null); });
  plot.addEventListener("blur", () => { if (data) point(null); });
  plot.addEventListener("keydown", (e) => {
    if (!data || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    point((at ?? data.cpu.length) + (e.key === "ArrowRight" ? 1 : -1));
  });
  pointed.forEach((p) => { p.hidden = true; });
  plot.hidden = marks.hidden = true;

  // Hooguit zo'n honderd punten: een gemiddelde per kwartier in plaats van per vijf minuten geeft een rustige lijn.
  const calmer = (list, size) => {
    const out = [];
    for (let end = list.length; end > 0; end -= size) { const part = list.slice(Math.max(0, end - size), end); out.unshift(part.reduce((a, b) => a + b, 0) / part.length); }
    return out;
  };
  // Hele uren (of bij een korte periode hele minuten) onder de grafiek, hooguit vijf.
  const ticks = (from, end) => {
    const span = (end - from) / 60000, step = [5, 10, 15, 30, 60, 120, 180, 360].find((m) => span / m <= 5) || 360, out = [];
    const first = new Date(from);
    first.setHours(0, 0, 0, 0);
    for (let m = Math.ceil((from - first) / 60000 / step) * step; ; m += step) {
      const at = new Date(first.getFullYear(), first.getMonth(), first.getDate(), 0, m), place = (100 * (at - from)) / (end - from);
      if (place > 93) return out;
      if (place > 3) out.push(h("span", { style: `left:${place}%;transform:translateX(-50%)` }, clock(at)));
    }
  };
  return {
    el,
    live(cpu, mem) { count(now[0], cpu, (v) => `${percent(v)} nu`); count(now[1], mem, (v) => `${percent(v)} nu`); },
    // Geeft de periode terug, voor naast de titel.
    set(day) {
      const enough = day.cpu.length > 3, size = Math.ceil(day.cpu.length / 100);
      plot.hidden = marks.hidden = !enough;
      wait.hidden = enough;
      if (!enough) { data = null; return ""; }
      data = { step: day.step * size, cpu: calmer(day.cpu, size), mem: calmer(day.mem, size), end: Date.now() };
      lines.draw([data.cpu, data.mem], 100, data.cpu.length);
      marks.replaceChildren(...ticks(time(0), data.end), h("span", { style: "right:0" }, "nu"));
      point(at);
      return day.full ? "Laatste 24 uur" : `Sinds ${clock(time(0))}`;
    },
  };
}

// Hoe vol de schijven zijn. De vier grootste als ring, de grootste buitenom; in de lijst ernaast staan ze allemaal.
const RINGS = 4, PLACE = { 2: ["Buitenste", "Binnenste"], 3: ["Buitenste", "Middelste", "Binnenste"], 4: ["Buitenste", "Tweede", "Derde", "Binnenste"] };
export function rings(storage) {
  const all = storage.slice().sort((a, b) => b.total - a.total), drawn = all.slice(0, RINGS), gap = drawn.length > 3 ? 19 : 21;
  const total = all.reduce((sum, d) => sum + d.total, 0), used = all.reduce((sum, d) => sum + d.used, 0);
  const arcs = drawn.map((d, i) => {
    const r = 110 - i * gap;
    return shape("circle", { class: "arc", cx: 120, cy: 120, r, pathLength: 100, "stroke-dasharray": `${Math.max(.6, Math.min(100, d.percent))} 100`, transform: "rotate(-90 120 120)" });
  });
  const picture = shape("svg", { viewBox: "0 0 240 240", role: "img", "aria-label": `Alle schijven samen zijn ${total ? number((100 * used) / total) : 0}% vol` },
    ...drawn.map((_, i) => shape("circle", { cx: 120, cy: 120, r: 110 - i * gap })), ...arcs,
    shape("text", { class: "big", x: 120, y: 126 }, total ? `${number((100 * used) / total)}%` : "–"), shape("text", { x: 120, y: 145 }, "totaal vol"));
  const list = all.map((d, i) => h("a", { href: "#/schijven", title: `${d.name}: ${bytes(d.used)} van ${bytes(d.total)}` }, h("span", { class: "cut" }, d.name), h("b", {}, `${number(d.percent)}%`),
    h("small", { class: "cut" }, [PLACE[drawn.length]?.[i] && `${PLACE[drawn.length][i]} ring`, d.percent >= 90 ? "bijna vol" : null, `${bytes(d.total - d.used)} vrij`].filter(Boolean).join(", "))));
  // Aanwijzen van een schijf of een ring licht ze allebei op.
  const mark = (at) => {
    picture.classList.toggle("pointed", at !== null && at < arcs.length);
    arcs.forEach((a, i) => a.classList.toggle("on", i === at));
    list.forEach((a, i) => a.classList.toggle("on", i === at));
  };
  [arcs, list].forEach((group) => group.forEach((el, i) => { el.addEventListener("pointerenter", () => mark(i)); el.addEventListener("pointerleave", () => mark(null)); }));
  list.forEach((el, i) => { el.addEventListener("focus", () => mark(i)); el.addEventListener("blur", () => mark(null)); });
  return h("div", { class: "viz" }, h("div", { class: "rings" }, picture, h("div", { class: "disks" }, list)));
}

// Een getal, of twee onder elkaar met hun naam erbij.
export function figure(names) {
  const cells = names.map(() => h("b", {}, "–"));
  return { el: h("div", { class: "figure" }, names.map((name, i) => h("span", {}, cells[i], name ? h("small", {}, name) : null))),
    set(values, format) { values.forEach((v, i) => (v === null || v === undefined ? (cells[i].textContent = "–") : count(cells[i], v, format))); } };
}
