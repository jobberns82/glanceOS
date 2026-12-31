// Eerste start: waar komt de appdata?
import { h, api, attempt, button, brand, jobNote, bytes, line, text, toast } from "../core.js";

export default function setup(root, done) {
  const box = h("div", { class: "panel setup" });
  root.replaceChildren(h("div", { class: "login" }, box));
  const choose = async (mount) => { if (await attempt(() => api("/api/appdata", { mount }))) done(); };
  const draw = async () => {
    const data = await api("/api/disks");
    const parts = data.disks.filter((d) => !d.system).flatMap((disk) => disk.parts.filter((p) => p.fstype).map((part) => {
      const mounted = part.mounts[0];
      return line("disk", text(part.label || disk.model, `${bytes(part.size)}, ${part.fstype}${mounted ? "" : ", niet aangekoppeld"}`), mounted ? button("Kiezen", () => choose(mounted))
        : button("Aankoppelen", async () => { await attempt(() => api("/api/disks/mount", { device: part.path })); setTimeout(draw, 800); }));
    }));
    box.replaceChildren(brand(), h("h2", {}, "Waar komt de appdata?"), h("p", { class: "soft", style: "margin-bottom:.5rem" }, "Hier bewaren je apps hun gegevens. Een aparte schijf is het handigst; later wijzigen kan bij Instellingen."),
      h("div", { class: "lines" }, line("disk", "Systeemschijf", button("Kiezen", () => choose(""))), parts), jobNote(data.job) || "");
    if (data.job?.status === "bezig") setTimeout(draw, 1500);
  };
  draw().catch((e) => toast(e.message, "error"));
}
