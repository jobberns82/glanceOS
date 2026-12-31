// Terminal op de server of in een container.
import { h, attempt, heading } from "../core.js";

// xterm is groot en alleen hier nodig, dus pas dan ophalen.
let loading = null;
const script = (src) => new Promise((resolve, reject) => {
  document.head.append(h("script", { src, onload: resolve, onerror: () => reject(new Error("De terminal kon niet worden geladen")) }));
});
function loadXterm() {
  if (!loading) {
    const style = new Promise((resolve) => document.head.append(h("link", { rel: "stylesheet", href: "vendor/xterm.css", onload: resolve, onerror: resolve })));
    loading = Promise.all([style, script("vendor/xterm.js").then(() => script("vendor/addon-fit.js"))]);
    loading.catch(() => { loading = null; });
  }
  return loading;
}

// Verbind een xterm met de server. Zonder container vraagt de server eerst het wachtwoord. Geeft de functie om te stoppen.
export function connect(box, container = "") {
  let stop = null, stopped = false;
  attempt(async () => {
    await loadXterm();
    if (!stopped) stop = open(box, container);
  });
  return () => { stopped = true; if (stop) stop(); stop = null; };
}

function open(box, container) {
  const mark = getComputedStyle(document.documentElement).getPropertyValue("--mark").trim();
  const term = new window.Terminal({ cursorBlink: true, fontSize: 13, lineHeight: 1.25, fontFamily: '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace', theme: { background: "#0b0e15", foreground: "#e3eaf8", cursor: mark, selectionBackground: "#3a4867" } });
  const fit = new window.FitAddon.FitAddon();
  term.loadAddon(fit);
  const inner = h("div");                                          // zonder witruimte, anders past er een regel te veel in
  box.append(inner);
  term.open(inner);
  const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/terminal?container=${encodeURIComponent(container)}`);
  socket.binaryType = "arraybuffer";
  const send = (value) => socket.readyState === 1 && socket.send(JSON.stringify(value));
  const resize = () => { if (box.isConnected) { fit.fit(); send({ size: [term.cols, term.rows] }); } };
  socket.onmessage = (e) => term.write(new Uint8Array(e.data));
  term.onData((data) => { send({ in: data }); if (data === "\r") setTimeout(resize, 300); });
  socket.onclose = () => term.write("\r\n[verbinding gesloten]\r\n");
  socket.onopen = () => { setTimeout(resize, 100); term.focus(); };
  const observer = new ResizeObserver(resize);
  observer.observe(box);
  return () => { observer.disconnect(); socket.close(); term.dispose(); };
}

export default function terminal(page) {
  const box = h("div", { class: "panel terminal" });
  page.append(heading("Terminal"), box);
  addEventListener("hashchange", connect(box), { once: true });
}
