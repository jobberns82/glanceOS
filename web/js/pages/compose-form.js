// Het formulier. Een veld met de focus wordt nooit overschreven of vervangen.
import { h, iconButton, pickFolder } from "../core.js";

const RESTART = [["", "Niet ingesteld"], ["unless-stopped", "Tenzij gestopt"], ["always", "Altijd"], ["on-failure", "Bij een fout"], ["no", "Nooit"]];
const RAW = /^[/.~$]/;   // alles wat niet zo begint is een map binnen appdata

export const EMPTY = "Het formulier verschijnt zodra er een compose staat";

export function createForm(box, sync) {
  let active = null, shape = "", locked = false, data = null, marked = [];
  const fields = new Map();   // veld -> {input, update}

  const linked = (variable) => {
    const keys = [];
    for (const s of data.services) {
      const check = (field, key) => { if (field.var === variable) keys.push(key); };
      check(s.image, `${s.name}|image`);
      check(s.restart, `${s.name}|restart`);
      s.ports.forEach((p, i) => { check(p.host, `${s.name}|ports|${i}|host`); check(p.container, `${s.name}|ports|${i}|container`); });
      s.volumes.forEach((v, i) => { check(v.host, `${s.name}|volumes|${i}|host`); check(v.container, `${s.name}|volumes|${i}|container`); });
      s.environment.forEach((e, i) => check(e.value, `${s.name}|environment|${i}|value`));
    }
    return keys;
  };

  function send(key, spec, value) {
    const entry = fields.get(key);
    const field = entry.field;
    const variable = sync.fieldVar[key] || field.var;
    sync.set(key, { ...spec, value, variable, linked: variable ? linked(variable) : [], placeholder: field.ph });
    // gekoppelde velden meteen meetonen
    if (variable) for (const [other, o] of fields) {
      if (other !== key && (sync.fieldVar[other] || o.field.var) === variable) o.input.value = value.replace(/^\$\{APPDATA\}\//, "");
    }
  }

  // Een tekstveld dat bij zijn eigen plek in de tekst hoort.
  function textField(key, spec, get, label, extra = {}) {
    const input = h("input", { "data-key": key, "aria-label": label, placeholder: label, autocomplete: "off", spellcheck: "false", ...extra });
    const entry = {
      input, field: {},
      update(row) {
        const field = get(row);
        this.field = field;
        const variable = sync.fieldVar[key] || field.var;
        const bound = variable && sync.bindings[variable];
        input.placeholder = field.ph || bound?.placeholder || label;
        input.classList.toggle("need", marked.includes(variable));
        if (document.activeElement !== input) input.value = field.v;
      },
    };
    input.addEventListener("input", () => send(key, spec, input.value));
    fields.set(key, entry);
    return input;
  }

  function hostField(key, spec, get) {
    const input = h("input", { "data-key": key, "aria-label": "Map op de server", autocomplete: "off", spellcheck: "false" });
    const wrap = h("div", { class: "prefix" }, h("span", {}, "appdata/"), input);
    const value = () => {
      const typed = input.value;
      if (entry.field.soort === "naam" || !typed || RAW.test(typed)) return typed;
      return `\${APPDATA}/${typed}`;
    };
    const entry = {
      input, field: {},
      update(row) {
        const field = get(row);
        this.field = field;
        const variable = sync.fieldVar[key] || field.var;
        const bound = variable && sync.bindings[variable];
        input.placeholder = field.ph || bound?.placeholder || (field.raw === "${APPDATA}" ? "hele appdatamap" : field.soort === "appdata" ? "app/config" : "/pad/op/de/server");
        input.classList.toggle("need", marked.includes(variable));
        if (document.activeElement !== input) {
          input.value = field.v;
          wrap.classList.toggle("absolute", field.soort !== "appdata");
        }
      },
    };
    input.addEventListener("input", () => {
      const variable = sync.fieldVar[key] || entry.field.var;
      wrap.classList.toggle("absolute", entry.field.soort === "naam" || (input.value !== "" && RAW.test(input.value)) || (input.value === "" && !!variable));
      send(key, spec, value());
    });
    fields.set(key, entry);
    const choose = iconButton("folder", "Map kiezen", () => pickFolder(input.value, (path) => {
      input.value = path;
      wrap.classList.add("absolute");
      send(key, spec, path);
    }));
    return h("div", { class: "host" }, wrap, choose);
  }

  function select(key, spec, get, options, label) {
    const input = h("select", { "data-key": key, "aria-label": label }, options.map(([v, t]) => h("option", { value: v }, t)));
    const entry = {
      input, field: {},
      update(row) {
        const field = get(row);
        this.field = field;
        const value = field.var ? field.raw : field.v;
        if (![...input.options].some((o) => o.value === value)) input.append(h("option", { value }, value));
        if (document.activeElement !== input) input.value = value;
      },
    };
    input.addEventListener("change", () => sync.set(key, { ...spec, value: input.value, linked: [] }));
    fields.set(key, entry);
    return input;
  }

  // Alle regels hebben dezelfde twee helften, zodat de velden recht onder elkaar staan.
  const titles = (...names) => h("div", { class: "row2 names", "aria-hidden": "true" }, names.map((name) => h("span", {}, name)));
  const row = (kind, left, ...rest) => h("div", { class: `row2 ${kind}` }, left, h("div", { class: "rest" }, rest));
  const section = (title, service, kind, names, rows, fill) => h("div", { class: "kind", "data-section": kind },
    h("h3", {}, title, iconButton("plus", `${title}: regel toevoegen`, () => { if (!locked) sync.add(service, kind, {}); })),
    rows.length ? titles(...names) : null,
    rows.map((item, i) => row(kind, ...fill(i), iconButton("trash", "Regel verwijderen", () => { if (!locked) sync.remove(service, kind, i); }))));

  function serviceForm(s) {
    const n = s.name;
    const spec = (sec, index, part) => ({ service: n, section: sec, index, part });
    return h("div", { class: "fields" }, h("div", { class: "kind first" }, titles("Image", "Herstarten"),
      row("basis", textField(`${n}|image`, { service: n, section: "image" }, (d) => d.image, "Image"),
        select(`${n}|restart`, { service: n, section: "restart" }, (d) => d.restart, RESTART, "Herstarten"))),
      section("Poorten", n, "ports", ["Op de server", "In de app"], s.ports, (i) => [
        textField(`${n}|ports|${i}|host`, spec("ports", i, "host"), (d) => d.ports[i].host, "Poort op de server", { inputmode: "numeric" }),
        textField(`${n}|ports|${i}|container`, spec("ports", i, "container"), (d) => d.ports[i].container, "Poort in de app", { inputmode: "numeric" }),
        select(`${n}|ports|${i}|protocol`, spec("ports", i, "protocol"), (d) => ({ v: d.ports[i].protocol }), [["tcp", "tcp"], ["udp", "udp"]], "Protocol")]),
      section("Mappen", n, "volumes", ["Op de server", "In de app"], s.volumes, (i) => {
        const key = `${n}|volumes|${i}|ro`, ro = h("input", { type: "checkbox", "data-key": key });
        ro.addEventListener("change", () => sync.set(key, { ...spec("volumes", i, "ro"), value: String(ro.checked), linked: [] }));
        fields.set(key, { input: ro, field: {}, update: (d) => { ro.checked = d.volumes[i].ro; } });
        return [hostField(`${n}|volumes|${i}|host`, spec("volumes", i, "host"), (d) => d.volumes[i].host),
          textField(`${n}|volumes|${i}|container`, spec("volumes", i, "container"), (d) => d.volumes[i].container, "Map in de app"),
          h("label", { class: "check" }, ro, "Alleen-lezen")];
      }),
      section("Omgevingsvariabelen", n, "environment", ["Naam", "Waarde"], s.environment, (i) => [
        textField(`${n}|environment|${i}|key`, spec("environment", i, "key"), (d) => ({ v: d.environment[i].key }), "Naam"),
        textField(`${n}|environment|${i}|value`, spec("environment", i, "value"), (d) => d.environment[i].value, "Waarde")]));
  }

  function draw() {
    const services = data.services;
    if (!services.some((s) => s.name === active)) active = services[0]?.name || null;
    const current = services.find((s) => s.name === active);
    const next = JSON.stringify([services.map((s) => s.name), active, current && [current.ports.length, current.volumes.length, current.environment.length]]);
    if (next !== shape) {
      const focused = box.contains(document.activeElement) ? document.activeElement : null;
      const keep = focused && { key: focused.dataset.key, value: focused.value, start: focused.selectionStart, end: focused.selectionEnd };
      shape = next;
      fields.clear();
      box.replaceChildren(...(current ? [services.length > 1 ? h("div", { class: "tabs small", role: "tablist", "aria-label": "Onderdelen van de app" }, services.map((s) =>
        h("button", { type: "button", role: "tab", "aria-selected": String(s.name === active), onclick: () => { active = s.name; shape = ""; draw(); } }, s.name))) : null,
      serviceForm(current)].filter(Boolean) : [h("p", { class: "empty" }, EMPTY)]));
      update(current);
      const again = keep && fields.get(keep.key);
      if (again) {
        again.input.value = keep.value;
        again.input.focus();
        if (keep.start !== null) again.input.setSelectionRange(keep.start, keep.end);
      }
    } else update(current);
  }

  function update(current) {
    if (current) for (const entry of fields.values()) entry.update(current);
    for (const entry of fields.values()) {
      entry.input.readOnly = locked;
      if (entry.input.tagName === "SELECT" || entry.input.type === "checkbox") entry.input.disabled = locked;
    }
  }

  return {
    render(next) { data = next; draw(); },
    lock(value) {
      locked = value;
      for (const { input } of fields.values()) {
        input.readOnly = value;
        if (input.tagName === "SELECT" || input.type === "checkbox") input.disabled = value;
      }
    },
    mark(names) {
      marked = names;
      if (!data || !names.length) return;
      const owner = data.services.find((s) => JSON.stringify(s).includes(`"var":"${names[0]}"`));
      if (owner) active = owner.name;
      shape = "";
      draw();
    },
  };
}
