// Zoeken naar apps en pagina's. Pijltjes kiezen, Enter opent.
import { h, icon, api, attempt } from "./core.js";
import { logo, address } from "./pages/apps.js";

export function finder(pages) {
  const list = h("div", { class: "found", id: "gevonden", hidden: true });
  const input = h("input", { type: "search", placeholder: "Zoeken", "aria-label": "Zoek een app of pagina", autocomplete: "off", spellcheck: "false", "aria-controls": "gevonden",
    onfocus: () => attempt(async () => { apps = (await api("/api/apps")).apps; draw(); }), oninput: () => { at = 0; draw(); }, onkeydown: keys });
  const box = h("div", { class: "find", role: "search", onfocusout: (e) => { if (!box.contains(e.relatedTarget)) close(); } }, icon("search"), input, list);
  let apps = [], at = 0;

  const close = () => { list.hidden = true; };
  const mark = () => [...list.querySelectorAll("a")].forEach((a, i) => { a.classList.toggle("active", i === at); if (i === at) a.scrollIntoView({ block: "nearest" }); });
  function draw() {
    const text = input.value.trim().toLowerCase();
    list.hidden = text.length < 2;
    if (list.hidden) return;
    const has = (words) => words.toLowerCase().includes(text);
    const done = () => { input.value = ""; close(); input.blur(); };
    const rows = [
      ...apps.filter((a) => has(`${a.title} ${a.name}`)).map((a) => { const link = address(a); return h("a", { href: link || `#/app/${a.name}`, target: link ? "_blank" : null, rel: "noopener", onclick: done }, logo(a, 27), h("span", { class: "cut" }, a.title)); }),
      ...pages.filter(([, label]) => has(label)).map(([id, label, symbol]) => h("a", { href: `#/${id}`, onclick: done }, icon(symbol), h("span", { class: "cut" }, label))),
    ];
    at = Math.min(at, Math.max(0, rows.length - 1));
    list.replaceChildren(...(rows.length ? rows : [h("p", {}, "Niets gevonden")]));
    mark();
  }
  function keys(event) {
    const rows = list.hidden ? [] : [...list.querySelectorAll("a")];
    if (event.key === "Escape") { input.value = ""; close(); }
    else if (event.key === "Enter" && rows[at]) { event.preventDefault(); rows[at].click(); }
    else if (["ArrowDown", "ArrowUp"].includes(event.key) && rows.length) { event.preventDefault(); at = (at + (event.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length; mark(); }
  }
  return box;
}
