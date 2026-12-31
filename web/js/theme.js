// Vóór het tekenen, zodat er geen flits is: licht of donker (of het systeem volgen) en het laatst bekende kleurenthema.
(function () {
  const root = document.documentElement, media = matchMedia("(prefers-color-scheme: dark)");
  const read = (key) => { try { return localStorage.getItem(key); } catch (e) { return null; } };
  const keep = (key, value) => { try { localStorage.setItem(key, value); } catch (e) { /* geen opslag */ } };
  let choice = read("glanceos-thema") || "auto";
  const apply = () => {
    root.dataset.theme = choice === "auto" ? (media.matches ? "donker" : "licht") : choice;
    root.dataset.keuze = choice;
    // De balk van de browser of telefoon in de kleur van de pagina.
    addEventListener("load", bar, { once: true });
    if (document.readyState === "complete") bar();
  };
  const bar = () => { document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue("--bg").trim(); };
  media.addEventListener("change", apply);
  window.setTheme = (value) => { choice = value; keep("glanceos-thema", value); apply(); };
  window.setColour = (value) => { root.dataset.kleur = value; keep("glanceos-kleur", value); apply(); };
  root.dataset.kleur = read("glanceos-kleur") || "blauw";
  apply();
})();
