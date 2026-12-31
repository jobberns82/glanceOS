"""De belangrijkste stromen in een echte browser. GLANCEOS_BROWSERS kiest welke."""
import os
import threading
import pytest
from conftest import FIXTURES
from glanceos.web import server

playwright = pytest.importorskip("playwright.sync_api")
BROWSERS = os.environ.get("GLANCEOS_BROWSERS", "chromium").split()
SNATCH = (FIXTURES / "snatch.yml").read_text()
# vertraging in de browser zelf, zodat typen gewoon doorgaat
SLOW = """const real = window.fetch;
window.fetch = async (url, options) => {
  if (String(url).includes("/api/compose/")) await new Promise((r) => setTimeout(r, 700));
  return real(url, options);
};"""


@pytest.fixture(params=BROWSERS)
def page(request, root):
    httpd = server.create(0, "127.0.0.1")
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    with playwright.sync_playwright() as p:
        browser = getattr(p, request.param).launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.base = f"http://127.0.0.1:{httpd.server_port}/"
        page.server = root
        yield page
        browser.close()
        httpd.shutdown()
        assert not errors, errors


def sign_in(page):
    page.goto(page.base)
    page.fill("input[name=user]", "job")
    page.fill("input[name=password]", "glanceos")
    page.click("button[type=submit]")
    page.get_by_role("button", name="Kiezen").first.click()
    page.wait_for_selector(".half")


def paste_new(page, text):
    page.goto(page.base + "#/app")
    page.fill("textarea[name=compose]", text)
    page.wait_for_selector("input[data-key$='|image']")


CONTRAST = """() => {
  const pen = document.createElement("canvas").getContext("2d", { willReadFrequently: true }), css = getComputedStyle(document.documentElement);
  const paint = (...layers) => { pen.clearRect(0, 0, 1, 1); for (const l of layers) { pen.fillStyle = l; pen.fillRect(0, 0, 1, 1); } return [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const v = (name) => css.getPropertyValue(name).trim();
  const light = (rgb) => rgb.map((c) => c / 255).map((c) => (c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [.2126, .7152, .0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  // zo licht is de gloed waar de eerste tekst begint (rond 40 px van boven)
  const glow = `color-mix(in srgb, ${v("--light")} 80%, ${v("--bg")})`, panel = [glow, v("--panel")];
  return { rustig: ratio(paint(v("--soft")), paint(...panel)), veld: ratio(paint(v("--soft")), paint(v("--bg2"), v("--panel"), v("--line"))), knop: ratio(paint(v("--onaccent")), paint(v("--accent"))),
    accent: ratio(paint(v("--tone")), paint(v("--bg2"), v("--panel"))), waarschuwing: ratio(paint(v("--warn")), paint(...panel)), fout: ratio(paint(v("--bad")), paint(v("--bg2"), v("--panel"))) };
}"""


def fits(page):
    """Niets steekt rechts buiten het scherm, ook niet verborgen in het schuivende deel."""
    return page.evaluate("[document.documentElement, document.querySelector('main')].every(e => e.scrollWidth <= e.clientWidth)")


def field(page, key):
    return page.locator(f"[data-key='{key}']")


def text(page):
    return page.input_value("textarea[name=compose]")


def settle(page):
    page.wait_for_timeout(1500)


def test_plakken_invullen_installeren_bewerken(page):
    sign_in(page)
    paste_new(page, SNATCH)
    page.wait_for_function("document.querySelector('textarea').value.includes('${APPDATA}/sab/config')")
    assert page.input_value("input[name=name]") == "snatch"
    page.click("button:has-text('Installeren')")
    page.wait_for_selector(".bar >> text=Nog in te vullen")
    field(page, "sabnzbd|volumes|1|host").press_sequentially("sab/incomplete", delay=10)
    page.click("button[role=tab]:has-text('transmission')")
    field(page, "transmission|environment|3|value").press_sequentially("geheim123", delay=10)
    settle(page)
    assert "PASS: geheim123" in text(page) and "TRANSMISSION_PASS=geheim123" in text(page)
    assert "${APPDATA}/sab/incomplete:/incomplete-downloads" in text(page)
    page.click("button:has-text('Installeren')")
    page.wait_for_selector("[data-app=snatch]")
    page.hover("[data-app=snatch]")
    page.click("[data-app=snatch] [aria-label=Meer]")
    page.click(".menu :text-is('Bewerken')")
    page.wait_for_selector("input[data-key='sabnzbd|ports|0|host']")
    field(page, "sabnzbd|ports|0|host").fill("9999")
    settle(page)
    page.click("button:has-text('Opslaan')")
    page.wait_for_selector("[data-app=snatch]")
    assert '"9999:8080"' in (page.server.path / "var/lib/glanceos/apps/snatch/docker-compose.yml").read_text()


def test_typen_met_trage_server(page):
    page.add_init_script(SLOW)
    sign_in(page)
    paste_new(page, SNATCH)
    page.click("button[role=tab]:has-text('transmission')")
    password = field(page, "transmission|environment|3|value")
    password.press_sequentially("wachtwoord", delay=400)
    assert password.input_value() == "wachtwoord"
    assert password.evaluate("e => e === document.activeElement")
    page.wait_for_timeout(2500)
    assert password.input_value() == "wachtwoord" and "PASS: wachtwoord\n" in text(page)
    assert "TRANSMISSION_PASS=wachtwoord\n" in text(page)
    password.fill("")
    page.wait_for_timeout(2500)
    assert "PASS: ${DC_PASS:?Vul DC_PASS in}" in text(page)


def test_nieuwe_rij_tijdens_typen(page):
    page.add_init_script(SLOW)
    sign_in(page)
    paste_new(page, "services:\n  web:\n    image: nginx\n")
    page.click("[aria-label='Poorten: regel toevoegen']")
    host = field(page, "web|ports|0|host")
    host.wait_for()
    host.press_sequentially("7000", delay=400)
    container = field(page, "web|ports|0|container")
    container.press_sequentially("80", delay=400)
    assert container.evaluate("e => e === document.activeElement")
    page.wait_for_timeout(2500)
    assert '- "7000:80"' in text(page) and host.input_value() == "7000"


def test_tekst_ongeldig_houdt_formulier(page):
    sign_in(page)
    paste_new(page, "services:\n  web:\n    image: nginx\n")
    page.fill("textarea[name=compose]", "services:\n  web: [")
    page.wait_for_selector("text=laatste geldige stand")
    assert field(page, "web|image").input_value() == "nginx"


def test_alle_paginas_openen(page):
    sign_in(page)
    for name in ("apps", "schijven", "schijven/sdb", "schijven/sdc", "gebruikers", "shares", "bestanden",
                 "taakbeheer", "monitor", "monitor/taken", "monitor/cpu", "monitor/mem", "monitor/net", "monitor/schijf", "monitor/temp", "monitor/gpu",
                 "monitor/container/bestaat-niet", "updates", "instellingen", "logboek", "dashboard/apps", "terminal", "dashboard"):
        page.goto(page.base + "#/" + name)
        page.wait_for_selector("main h1")
        page.wait_for_timeout(300)
        assert not page.locator(".toast.error").count(), (name, page.locator(".toast").all_inner_texts())


def test_instellingen_uitgelijnd(page):
    sign_in(page)
    page.goto(page.base + "#/instellingen")
    page.wait_for_selector(".settings .line >> nth=10")
    rights = page.eval_on_selector_all(".settings .ctl", "els => els.filter(e => e.children.length).map(e => Math.round(e.getBoundingClientRect().right))")
    texts = page.eval_on_selector_all(".settings .text", "els => els.map(e => Math.round(e.getBoundingClientRect().left))")
    assert len(set(rights)) == 1 and len(set(texts)) == 1, (rights, texts)
    with page.expect_download() as download:
        page.locator(".settings").get_by_text("Downloaden").click()
    assert download.value.suggested_filename.startswith("glanceos-backup-")


def test_opslaan_verschijnt_pas_na_een_wijziging(page):
    sign_in(page)
    page.goto(page.base + "#/instellingen")
    save = page.locator(".settings .line", has_text="Servernaam").get_by_role("button", name="Opslaan")
    page.wait_for_selector("input[name=hostname]")
    assert not save.is_visible()
    page.fill("input[name=hostname]", "thuis")
    save.click()
    page.wait_for_selector("text=Opgeslagen")
    assert not save.is_visible() and ["hostnamectl", "set-hostname", "thuis"] in page.server.fake.calls


def test_energiemenu(page):
    """Uitgesteld opstarten staat er alleen als het moederbord een wekker heeft, en plant die echt."""
    sign_in(page)
    page.click("aside button:has-text('Energie')")
    assert [t.strip() for t in page.locator(".menu button").all_inner_texts()] == ["Herstarten", "Uitschakelen"]
    page.click(".menu :text('Herstarten')")
    page.get_by_role("dialog").get_by_role("button", name="Annuleren").click()
    clock = page.server.path / "sys/class/rtc/rtc0"
    (clock / "device/power").mkdir(parents=True)
    (clock / "device/power/wakeup").write_text("enabled")
    (clock / "wakealarm").write_text("")
    page.reload()
    page.click(".hd .pick")                                         # hetzelfde menu als links
    page.click(".menu :text('Uitgesteld opstarten')")
    page.fill("dialog input[type=time]", "03:30")
    page.click("button:has-text('Uitschakelen en plannen')")
    page.wait_for_selector("text=De server start om 03:30 weer op")
    assert (clock / "wakealarm").read_text().startswith("+")
    assert page.server.fake.calls[-1] == ["systemctl", "--no-block", "poweroff"]


def test_herstarten(page):
    sign_in(page)
    page.click("aside button:has-text('Energie')")
    page.click(".menu :text('Herstarten')")
    page.get_by_role("dialog").get_by_role("button", name="Herstarten").click()
    page.wait_for_selector("text=Even geduld")
    assert ["systemctl", "--no-block", "reboot"] in page.server.fake.calls


def test_apptegel(page):
    from glanceos.apps import store
    store.save("een", "services:\n  web:\n    image: nginx\n    ports: ['8081:80']\n")
    sign_in(page)
    page.goto(page.base + "#/apps")
    page.wait_for_selector(".tile")
    box = lambda s: page.locator(s).bounding_box()
    tile, logo, name, dot = box(".tile"), box(".tile .logo"), box(".tile b"), box(".tile .dot")
    # logo in het midden met de naam eronder, rond statuspuntje rechtsboven op het logo
    middle = lambda b: [b["x"] + b["width"] / 2, b["y"] + b["height"] / 2]
    assert name["y"] >= logo["y"] + logo["height"] and abs(middle(logo)[0] - middle(tile)[0]) < 1
    assert dot["x"] > middle(logo)[0] and dot["y"] < logo["y"] and abs(dot["width"] - dot["height"]) < 1
    # de menuknop verschijnt bij aanwijzen en met het toetsenbord
    see = "getComputedStyle(document.querySelector('.tile .bare')).opacity"
    assert page.evaluate(see) == "0"
    page.hover(".tile")
    page.wait_for_function(f"{see} === '1'")
    # logo en naam openen de app; de menuknop blijft een eigen knop
    hit = "([x, y]) => document.elementFromPoint(x, y).closest('a, button').className"
    assert page.evaluate(hit, middle(logo)) == "open"
    assert page.evaluate(hit, middle(name)) == "open"
    assert page.evaluate(hit, middle(box(".tile .bare"))) == "bare"


def test_tegels_slepen(page):
    sign_in(page)
    for name in ("een", "twee", "drie"):
        page.evaluate("""n => fetch('/api/apps', {method: 'POST', headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({name: n, new: true, text: 'services:\\n  web:\\n    image: nginx\\n'})})""", name)
    page.goto(page.url.split("#")[0] + "#/apps")
    page.wait_for_selector(".tile >> nth=2")
    names = lambda: page.eval_on_selector_all(".tile", "els => els.map(e => e.dataset.app)")
    assert names() == ["drie", "een", "twee"]
    first, last = page.locator(".tile >> nth=0").bounding_box(), page.locator(".tile >> nth=2").bounding_box()
    page.mouse.move(first["x"] + 30, first["y"] + 20)
    page.mouse.down()
    page.mouse.move(first["x"] + 60, first["y"] + 20, steps=3)
    page.mouse.move(last["x"] + last["width"] - 10, last["y"] + 20, steps=10)
    page.mouse.up()
    assert names() == ["een", "twee", "drie"]
    page.wait_for_timeout(500)
    page.reload()
    page.wait_for_selector(".tile >> nth=2")
    assert names() == ["een", "twee", "drie"]
    assert page.url.endswith("#/apps")


def test_menu_op_telefoon_en_computer(page):
    page.set_viewport_size({"width": 390, "height": 760})
    sign_in(page)
    now = ".nav a[aria-current]"
    for width in (390, 1300):
        page.set_viewport_size({"width": width, "height": 800})
        assert page.locator(".nav a").count() == 7
        for name in ("Bestanden", "Gebruikers"):
            page.click(f".nav a[title={name}]")
            page.wait_for_selector(f"h1:has-text('{name}')")
            assert page.locator(now).get_attribute("title") == name
        # een pagina zonder eigen plek in het menu hoort bij een andere; het menu wijst dan die aan
        page.click(".nav a[title=Dashboard]")
        for tab in ("Apps", "Updates", "Logboek", "Overzicht"):
            page.click(f".tabs a:has-text('{tab}')")
            page.wait_for_selector(f".tabs a[aria-current]:has-text('{tab}')")
            assert page.locator(now).get_attribute("title") == "Dashboard"
        page.click("a[title=Instellingen]:visible")
        page.wait_for_selector("h1:has-text('Instellingen')")
        assert not page.locator(now).count() and fits(page)
    page.click("button:has-text('Uitloggen')")
    page.wait_for_selector("input[name=password]")


def test_meerdere_mappen_delen(page):
    for naam in ("Media", "Films"):
        (page.server.path / "mnt" / naam).mkdir(parents=True)
    sign_in(page)
    page.goto(page.base + "#/shares")
    page.wait_for_selector("text=Nog geen shares")
    page.click("button:has-text('Nieuwe share')")
    page.click("text=Meerdere mappen tegelijk")
    page.wait_for_selector("text=Meerdere mappen delen")
    page.wait_for_selector("dialog label.line input[type=checkbox]")
    boxes = page.locator("dialog label.line input[type=checkbox]")
    assert boxes.count() >= 2
    page.screenshot(path="/tmp/meerdere.png")
    assert not page.locator(".toast.error").count()


def test_compose_downloaden_en_slepen(page):
    sign_in(page)
    paste_new(page, "services:\n  web:\n    image: nginx\n")
    page.fill("input[name=name]", "demo")
    page.click("button:has-text('Installeren')")
    page.wait_for_selector("[data-app=demo]")
    # downloaden: via het menu van de tegel
    page.locator("[data-app=demo]").click(button="right")
    with page.expect_download() as download:
        page.click(".menu :text-is('Compose downloaden')")
    assert download.value.suggested_filename == "demo-docker-compose.yml"
    assert "image: nginx" in open(download.value.path()).read()
    page.goto(page.base + "#/app/demo")
    page.click("header [aria-label=Meer]")
    page.wait_for_selector(".menu :text-is('Compose downloaden')")
    assert not page.locator(".menu :text-is('Bewerken')").count()   # hier ben je al
    page.screenshot(path="/tmp/editor.png")
    # slepen: een yaml-bestand in een nieuw compose-veld
    page.goto(page.base + "#/app")
    page.wait_for_selector("textarea[name=compose]")
    page.evaluate("""(yaml) => {
      const data = new DataTransfer();
      data.items.add(new File([yaml], "docker-compose.yml", { type: "text/yaml" }));
      document.querySelector("textarea[name=compose]").dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true }));
    }""", "services:\n  web:\n    image: redis\n")
    page.wait_for_selector("input[data-key$='|image']")
    assert "image: redis" in text(page)


def test_fout_in_venster_is_zichtbaar(page):
    sign_in(page)
    page.goto(page.base + "#/gebruikers")
    page.wait_for_selector("main h1")
    page.evaluate("import('/js/core.js').then(m => m.dialog('Proef', m.h('div', {}, 'x'), []))")
    page.wait_for_selector("dialog[open]")
    page.evaluate("import('/js/core.js').then(m => m.toast('Proeffout', 'error'))")
    toast = page.locator(".toast", has_text="Proeffout")
    page.wait_for_timeout(600)
    page.screenshot(path="/tmp/toast.png")
    # De rest van de pagina is tijdens een venster inert; de melding moet dus zelf bovenaan de laag staan.
    assert page.evaluate("document.getElementById('toasts').matches(':popover-open')")
    assert toast.is_visible()


def test_knoppen_onder_de_tekst_op_een_telefoon(page):
    page.set_viewport_size({"width": 390, "height": 800})
    sign_in(page)
    page.goto(page.base + "#/schijven/sdb")
    row = page.locator(".line.tall", has_text="Media 2")
    words, control = row.locator(".text").bounding_box(), row.locator(".btn").first.bounding_box()
    assert control["y"] + control["height"] <= words["y"] + words["height"] + 12 or control["y"] >= words["y"] + words["height"] - 1
    assert control["x"] >= words["x"] + words["width"] - 1 or control["y"] >= words["y"] + words["height"] - 1


def test_monitor_overzicht_en_grafieken(page):
    from glanceos.system import monitor
    page.server.fake.containers["web"] = ["nginx", "db"]
    sign_in(page)
    monitor.sample_containers()
    page.goto(page.base + "#/monitor")
    page.wait_for_selector(".live a")
    assert page.locator(".live a").count() >= 4 and page.locator(".server dt").count() >= 3
    # Een snelheid vraagt twee metingen; tot de tweede binnen is staat er een streepje.
    page.locator("[data-meting=Netwerk] .figure", has_text="bit/s").wait_for(timeout=15000)
    sizes = page.eval_on_selector_all(".live a", "els => els.slice(0, 4).map(e => [Math.round(e.offsetWidth), Math.round(e.offsetHeight)].join())")
    assert len(set(sizes)) == 1, sizes                              # gelijke vakken naast elkaar
    page.wait_for_selector("a.containers")
    assert page.locator("a.containers").count() == 2
    page.click(".tabs a:has-text('Taakbeheer')")
    page.locator("div.processes:not(.th)").nth(1).wait_for()        # de eerste meting duurt even
    page.fill("[aria-label='Taak zoeken']", "zzzzzzzz")
    page.wait_for_selector("text=Geen taken gevonden")
    page.fill("[aria-label='Taak zoeken']", "")
    page.click(".tabs a:has-text('Overzicht')")
    # Een meting opent een eigen pagina met grafieken, geen venster.
    page.click("[data-meting=Processor]")
    page.wait_for_selector(".chart svg")
    assert not page.locator("dialog[open]").count()
    assert page.locator(".charts.cores .chart").count() >= 1
    page.click("button:has-text('1 uur')")
    assert page.locator(".top .seg [aria-pressed=true]").inner_text() == "1 uur"
    page.locator(".chart .plot").first.hover()
    page.wait_for_selector(".readout .time")
    assert not page.locator(".toast.error").count()
    page.click(".trail a:has-text('Monitor')")
    page.click("a.containers >> nth=0")
    page.wait_for_selector("h1:has-text('web-')")
    assert page.locator(".chart").count() == 4


def test_monitor_past_op_elk_scherm(page):
    sign_in(page)
    for width in (1440, 1100, 390):
        page.set_viewport_size({"width": width, "height": 900})
        for name in ("monitor", "monitor/taken", "monitor/cpu", "monitor/net"):
            page.goto(page.base + "#/" + name)
            page.wait_for_selector("main h1")
            page.wait_for_timeout(400)
            assert fits(page), (width, name)


def test_zoeken_naar_updates_laat_geen_melding_staan(page):
    sign_in(page)
    page.goto(page.base + "#/updates")
    page.click("button:has-text('Updates zoeken')")
    page.wait_for_timeout(4000)
    assert not page.locator("main .note").count()
    assert not page.locator(".notices").is_visible()                # niets aan de hand: ook geen leeg vak


def test_verversen_tijdens_slepen_verdubbelt_geen_tegel(page):
    from glanceos.apps import store
    for name in ("een", "twee", "drie"):
        store.save(name, f"services:\n  {name}:\n    image: nginx\n")
    sign_in(page)
    page.goto(page.base + "#/apps")
    page.wait_for_selector(".tile >> nth=2")
    page.wait_for_timeout(800)
    slow = []

    def later(route):                                               # het eerste antwoord komt pas als het slepen bezig is
        slow.append(route) if not slow else route.continue_()
    page.route("**/api/apps", later)
    for _ in range(100):
        if slow:
            break
        page.wait_for_timeout(100)
    first, last = page.locator(".tile >> nth=0").bounding_box(), page.locator(".tile >> nth=2").bounding_box()
    page.mouse.move(first["x"] + 30, first["y"] + 20)
    page.mouse.down()
    page.mouse.move(first["x"] + 60, first["y"] + 20, steps=3)
    store.set_meta("twee", title="Andere naam")                     # er is iets nieuws, dus de pagina wil opnieuw tekenen
    slow[0].continue_()
    page.wait_for_timeout(500)
    page.mouse.move(last["x"] + last["width"] - 10, last["y"] + 20, steps=10)
    page.mouse.up()
    names = page.eval_on_selector_all(".tile", "els => els.map(e => e.dataset.app)")
    assert sorted(names) == ["drie", "een", "twee"], names


def test_verversen_laat_ongewijzigde_tegels_staan(page):
    from glanceos.apps import store
    for name in ("een", "twee"):
        store.save(name, f"services:\n  {name}:\n    image: nginx\n")
    sign_in(page)
    for address, tiles in (("#/apps", ".tile"), ("#/dashboard", ".rows .tb")):
        page.goto(page.base + address)
        page.wait_for_selector(f"{tiles} >> nth=1")
        page.eval_on_selector_all(tiles, "els => els.forEach(e => { e.old = true; })")
        fresh = f"zz {address[2:]}"                                  # blijft in de lijst op dezelfde plek
        store.set_meta("twee", title=fresh)
        page.wait_for_selector(f"{tiles}:has-text('{fresh}')", timeout=15000)
        assert page.eval_on_selector_all(tiles, "els => els.map(e => !!e.old)") == [True, False]


def test_app_update_wacht_niet_op_het_systeem(page, monkeypatch):
    """De update staat op de tegel zodra de registry antwoordt, ook als apt heel traag is, en is daar te installeren."""
    import time
    from glanceos.apps import store, updates
    from glanceos.system import packages
    monkeypatch.setattr(packages, "upgradable", lambda: time.sleep(15) or [])
    monkeypatch.setattr(updates, "_searched", None)
    for name in ("demo", "ander"):
        store.save(name, f"services:\n  {name}:\n    image: nginx\n")
    monkeypatch.setattr(updates, "compare", lambda name: ({"versie": ["1.0.0", "1.1.0"], "nieuw": "x"} if name == "demo" else None, ""))
    sign_in(page)
    started = time.monotonic()
    page.goto(page.base + "#/apps")
    page.click("[data-app=demo] .fresh", timeout=6000)
    assert time.monotonic() - started < 6 and page.locator(".fresh").count() == 1
    page.wait_for_selector("dialog >> text=1.0.0 → 1.1.0")
    page.click("dialog button:has-text('Bijwerken')")
    page.wait_for_selector(".fresh", state="detached", timeout=10000)


def test_nergens_null_of_undefined(page):
    sign_in(page)
    for name in ("dashboard", "monitor", "monitor/taken", "apps", "schijven", "schijven/sdb", "gebruikers", "shares", "updates", "instellingen", "logboek"):
        page.goto(page.base + "#/" + name)
        page.wait_for_selector("main h1")
        page.wait_for_timeout(500)
        words = page.locator("main").inner_text().split()
        assert not {"null", "undefined", "NaN", "[object"} & set(words), name


def test_selectie_blijft_na_mislukte_bestandstaak(page):
    from glanceos.core import jobs, paths
    from glanceos.core.errors import Fout
    (paths.p("/mnt/Data") / "map").mkdir(parents=True)
    sign_in(page)

    def mislukt(job):
        raise Fout("De schijf is vol")
    jobs.start("bestanden", "Kopiëren", mislukt)
    page.goto(page.base + "#/bestanden/" + "%2Fmnt%2FData")
    page.wait_for_selector("text=De schijf is vol")
    page.check("main input[type=checkbox]")
    page.wait_for_timeout(3500)
    assert page.is_checked("main input[type=checkbox]")
    page.click("text=Sluiten")
    page.wait_for_selector("text=De schijf is vol", state="detached")


def test_keuze_bij_terugdraaien_blijft_staan(page):
    import time
    from glanceos.system import selfupdate
    old = list(selfupdate._cache)
    selfupdate._cache[:] = [time.time(), [{"version": v, "notes": "", "url": "", "size": 1} for v in ("0.3.0", "0.2.0", "0.1.0")]]
    try:
        sign_in(page)
        page.goto(page.base + "#/updates")
        page.select_option("select[aria-label='Oudere versie']", "0.1.0")
        page.wait_for_timeout(3800)
        assert page.input_value("select[aria-label='Oudere versie']") == "0.1.0"
    finally:
        selfupdate._cache[:] = old


def test_terminal_sluit_mee_met_de_pagina(page):
    """xterm wordt pas opgehaald als het nodig is, en past in zijn vak."""
    asked = []
    page.on("request", lambda r: asked.append(r.url))
    sign_in(page)
    assert not [u for u in asked if "xterm" in u]
    page.goto(page.base + "#/terminal")
    page.wait_for_selector(".terminal .xterm-screen")
    page.wait_for_timeout(500)
    outer, inner = page.locator(".terminal").first.bounding_box(), page.locator(".xterm-screen").bounding_box()
    assert inner["y"] + inner["height"] <= outer["y"] + outer["height"] + 1


def test_dashboard_toont_zes_apps_op_de_gekozen_volgorde(page):
    from glanceos.apps import store
    for name in "abcdefgh":
        store.save(name, f"services:\n  {name}:\n    image: nginx\n")
    sign_in(page)
    names = lambda: page.eval_on_selector_all(".rows .tb", "els => els.map(e => e.dataset.app).join('')")
    page.wait_for_selector(".rows .tb >> nth=5")
    assert names() == "abcdef"
    page.click("[title=Volgorde]")
    page.click(".menu :text-is('Naam')")
    page.reload()
    page.wait_for_selector(".rows .tb >> nth=5")
    assert page.locator("[title=Volgorde]").inner_text().strip() == "Naam"  # onthouden
    page.click(".tabs a:has-text('Apps')")
    page.wait_for_selector(".rows .tb >> nth=7")
    page.locator("[data-app=b]").click(button="right")
    page.wait_for_selector(".menu :text-is('Bewerken')")


def test_verloop_van_de_dag(page):
    """Aanwijzen en de pijltjes geven de waarden op dat moment; zonder genoeg metingen staat er uitleg."""
    empty = {"step": 5, "full": False, "cpu": [], "mem": []}
    page.route("**/api/monitor/day", lambda r: r.fulfill(json=empty))
    sign_in(page)
    page.wait_for_selector("text=Het verloop verschijnt")
    page.unroute("**/api/monitor/day")
    page.route("**/api/monitor/day", lambda r: r.fulfill(json={"step": 300, "full": True, "cpu": [10] * 288, "mem": [40] * 288}))
    page.reload()
    page.wait_for_selector("text=Laatste 24 uur")
    assert page.locator(".hours span").count() >= 4 and not page.locator(".tip").is_visible()
    box = lambda s: page.locator(s).bounding_box()
    assert abs(box(".day svg")["height"] - box(".day")["height"]) < 1   # anders past de lijn niet bij de percentages ernaast
    page.hover(".day")
    page.wait_for_selector(".tip:has-text('40% geheugen')")
    page.mouse.move(5, 5)
    assert not page.locator(".tip").is_visible()
    page.focus(".day")
    page.keyboard.press("ArrowLeft")
    page.wait_for_selector(".tip:has-text('10% processor')")


def test_melding_als_de_server_wegvalt(page):
    sign_in(page)
    bar = page.locator(".notices .line", has=page.locator(".offline"))
    assert not bar.is_visible()
    page.route("**/api/dashboard", lambda route: None)                 # een server die uit staat antwoordt niet
    page.wait_for_timeout(5500)
    page.route("**/api/session", lambda route: route.abort())
    page.wait_for_selector(".notices .offline", timeout=20000)
    assert "Geen verbinding met de server" in bar.inner_text() and "Gegevens van" in bar.inner_text()
    page.unroute("**/api/session")
    page.unroute("**/api/dashboard")
    with page.expect_response("**/api/dashboard", timeout=8000):       # de pagina hangt niet op de oude vraag
        page.wait_for_selector(".offline", state="detached", timeout=8000)


def test_een_gemiste_controle_geeft_geen_melding(page):
    sign_in(page)
    missed = []

    def once(route):
        if missed:
            return route.continue_()
        missed.append(1)
        route.abort()
    page.route("**/api/session", once)
    for _ in range(20):
        page.wait_for_timeout(500)
        assert not page.locator(".offline").is_visible()
    assert missed


def test_schijven_als_ringen(page):
    """De vier grootste als ring, in de lijst ernaast staan ze allemaal."""
    disks = [{"name": n, "total": t * 10**9, "used": u * 10**9, "percent": 100 * u / t} for n, t, u in (("Systeem", 500, 100), ("A", 8000, 7600), ("B", 4000, 1000), ("C", 3000, 30), ("D", 2000, 1000), ("E", 100, 1))]

    def fill(route):
        route.fulfill(json={**route.fetch().json(), "storage": disks})
    page.route("**/api/dashboard", fill)
    sign_in(page)
    page.wait_for_selector(".rings")
    assert page.locator(".rings .arc").count() == 4 and page.locator(".disks a").count() == 6
    assert "bijna vol" in page.locator(".disks a").first.inner_text() and "55%" in page.locator(".rings .big").text_content()
    page.hover(".disks a >> nth=1")
    assert page.locator(".rings .arc.on").count() == 1


def test_kleurenthema_en_weergave(page):
    sign_in(page)
    root = "document.documentElement.dataset"
    assert page.evaluate(f"{root}.kleur") == "blauw"
    page.goto(page.base + "#/instellingen")
    page.click("[aria-label=Kleurenthema] [title=Petrol]")
    assert page.evaluate(f"{root}.kleur") == "petrol"
    page.click("[aria-label=Weergave] [title=Donker]")
    assert page.evaluate(f"{root}.theme") == "donker"
    page.click(".theme")                                            # de knop bovenaan wisselt meteen
    assert page.evaluate(f"{root}.theme") == "licht"
    page.wait_for_timeout(300)
    page.evaluate("localStorage.clear()")                           # een andere browser: het thema komt van de server
    page.reload()
    page.wait_for_selector("h1:has-text('Instellingen')")
    assert page.evaluate(f"{root}.kleur") == "petrol"
    assert not page.locator(".toast.error").count()


def test_metingen_blijven_staan_bij_verversen(page):
    sign_in(page)
    page.goto(page.base + "#/monitor")
    page.wait_for_selector(".live a")
    page.eval_on_selector_all(".live a", "els => els.forEach(e => { e.old = true; })")
    page.wait_for_timeout(5600)
    assert all(page.eval_on_selector_all(".live a", "els => els.map(e => !!e.old)"))


def test_geen_pagina_valt_buiten_beeld(page):
    sign_in(page)
    for width in (1440, 1000, 390):
        page.set_viewport_size({"width": width, "height": 850})
        for name in ("dashboard", "apps", "app", "schijven", "schijven/sdb", "gebruikers", "shares", "bestanden", "updates", "instellingen", "logboek", "dashboard/apps", "terminal"):
            page.goto(page.base + "#/" + name)
            page.wait_for_selector("main h1")
            page.wait_for_timeout(300)
            assert fits(page), (width, name)


def test_tekst_is_leesbaar_in_elk_thema(page):
    """Rustige tekst op het lichtste stuk van de achtergrond, en witte letters op de hoofdknop."""
    sign_in(page)
    for theme in ("licht", "donker"):
        for colour in ("blauw", "oranje", "petrol", "paars", "magenta"):
            page.evaluate("([k, t]) => { setColour(k); setTheme(t); }", [colour, theme])
            low = page.evaluate(CONTRAST)
            assert min(low.values()) >= 4.5, (theme, colour, low)


def test_overzicht_is_uitgelijnd(page):
    sign_in(page)
    page.wait_for_selector(".rings")
    page.wait_for_function("!document.querySelector('.page').getAnimations().length")  # pas meten als de pagina stilstaat
    boxes = [page.locator(".dash > .panel").nth(i).bounding_box() for i in range(4)]
    head = page.locator(".hd").bounding_box()
    same = lambda values: max(values) - min(values) < 1
    assert same([b["width"] for b in boxes]) and same([b["height"] for b in boxes]), boxes
    assert same([boxes[0]["x"], boxes[2]["x"], head["x"]]) and same([b["x"] + b["width"] for b in (boxes[1], boxes[3], head)])
    gaps = [boxes[1]["x"] - boxes[0]["x"] - boxes[0]["width"], boxes[2]["y"] - boxes[0]["y"] - boxes[0]["height"], boxes[0]["y"] - head["y"] - head["height"]]
    assert same(gaps), gaps                                         # overal dezelfde tussenruimte
    side = page.locator(".side").bounding_box()
    assert same([side["x"], side["y"], 900 - side["y"] - side["height"], 1440 - head["x"] - head["width"]])


def test_dashboard_herstelt_na_mislukte_eerste_keer(page):
    sign_in(page)
    failed = []

    def once(route):
        failed.append(1)
        route.abort() if len(failed) == 1 else route.continue_()
    page.route("**/api/dashboard", once)
    page.reload()
    page.wait_for_selector(".toast.error")
    page.wait_for_function("document.querySelector('.kv dd')?.textContent.length > 1", timeout=12000)


def test_waarschuwingen_staan_op_elke_pagina(page, monkeypatch):
    """Rood is kapot of gestopt, oranje vraagt aandacht; een nieuwe versie is weg te klikken."""
    from glanceos.web import routes_system
    # Op de server nagebootst en niet in de browser: na Instellingen draait er een service worker en dan slaat Safari dat over.
    monkeypatch.setattr(routes_system, "attention", lambda: [{"tekst": "Bijna vol", "link": "#/schijven"}, {"tekst": "Gestopt", "link": "#/apps", "fout": True}])
    monkeypatch.setattr(routes_system.selfupdate, "state", lambda *_: {"current": "0.0.1", "new": {"version": "9.9.9", "notes": ""}, "older": [], "previous": "", "problem": ""})
    sign_in(page)
    page.reload()
    page.wait_for_selector(".facts >> text=2 meldingen")
    for name in ("apps", "schijven/sdb", "instellingen", "dashboard"):
        page.goto(page.base + "#/" + name)
        page.wait_for_selector(".notices .line >> nth=2")
        marks = page.eval_on_selector_all(".notices .state", "els => els.map(e => getComputedStyle(e, '::before').backgroundColor)")
        assert len(set(marks)) == 3
        assert page.locator(".notices").bounding_box()["y"] > page.locator("h1").bounding_box()["y"]
    page.click("text=Negeren")
    assert page.locator(".notices .line").count() == 2
    page.reload()
    page.wait_for_selector(".notices .line >> nth=1")
    assert page.locator(".notices .line").count() == 2


def test_venster_en_menu_gaan_direct_dicht(page):
    """Het beeld mag nog vervagen, maar de pagina is meteen weer te bedienen en er blijft niets achter."""
    sign_in(page)
    page.evaluate("import('/js/core.js').then(m => m.confirmDialog('Proef', 'x', 'Verwijderen', () => {}))")
    page.wait_for_selector("dialog[open]")
    page.keyboard.press("Escape")
    page.wait_for_selector("dialog", state="detached")
    page.click("[title=Volgorde]")
    page.wait_for_timeout(300)
    origin = page.evaluate("getComputedStyle(document.querySelector('.menu')).transformOrigin").split()
    assert float(origin[1][:-2]) < 0                                # het menu groeit uit de knop erboven
    page.keyboard.press("Escape")
    assert not page.locator(".menu:not(.gone)").count()
    page.wait_for_selector(".menu.gone", state="detached")


def test_tegel_blijft_onder_de_muis(page):
    from glanceos.apps import store
    for name in ("een", "twee", "drie", "vier"):
        store.save(name, f"services:\n  {name}:\n    image: nginx\n")
    sign_in(page)
    page.goto(page.url.split("#")[0] + "#/apps")
    page.wait_for_selector(".tile >> nth=3")
    page.wait_for_function("!document.querySelector('.page').getAnimations().length")  # pas meten als de pagina stilstaat
    box = page.locator(".tile >> nth=0").bounding_box()
    page.mouse.move(box["x"] + 40, box["y"] + 20)
    page.mouse.down()
    for x, y in ((120, 25), (box["width"] + 60, 30), (box["width"] + 80, box["height"] + 25), (70, box["height"] + 20)):
        page.mouse.move(box["x"] + x, box["y"] + y, steps=6)
        page.wait_for_timeout(60)
        now = page.locator(".tile.dragging").bounding_box()
        center = now["x"] + now["width"] / 2 - (box["x"] + x - 40 + box["width"] / 2), now["y"] + now["height"] / 2 - (box["y"] + y - 20 + box["height"] / 2)
        assert abs(center[0]) < 2 and abs(center[1]) < 2, center
    page.mouse.up()
    page.wait_for_selector(".tile.dragging", state="detached")
    assert not page.locator(".tiles.sorting").count() and not page.evaluate("[...document.querySelectorAll('.tile')].some(e => e.style.transform)")


def test_groot_genoeg_voor_een_vinger(page):
    sign_in(page)
    address = page.url.split("#")[0]
    options = {"viewport": {"width": 390, "height": 844}, "has_touch": True, "storage_state": page.context.storage_state()}
    browser = page.context.browser
    context = browser.new_context(**options, **({} if browser.browser_type.name == "firefox" else {"is_mobile": True}))
    phone = context.new_page()
    phone.goto(address)
    phone.wait_for_selector(".half")
    if phone.evaluate("matchMedia('(pointer: coarse)').matches"):
        for name in ("dashboard", "monitor", "apps", "bestanden", "schijven", "shares", "gebruikers", "updates", "instellingen", "app"):
            phone.goto(f"{address}#/{name}")
            phone.wait_for_timeout(700)
            small = phone.evaluate("[...document.querySelectorAll('#root :is(.btn, .sq, .bare, .seg button, .tabs a, .nav a, input:not([type=checkbox]):not([type=file]), select)')].filter(e => e.offsetParent && e.offsetHeight < 44).map(e => e.outerHTML.slice(0, 90))")
            assert not small, (name, small)
            assert fits(phone), name
    context.close()


def test_tekst_groeit_mee(page):
    sign_in(page)
    size = "parseFloat(getComputedStyle(document.body).fontSize)"
    before = page.evaluate(size)
    page.evaluate("document.documentElement.style.fontSize = '20px'")
    assert abs(page.evaluate(size) - before * 1.25) < 0.05             # Firefox rondt iets anders af


def test_zoeken_opent_app_of_pagina(page):
    from glanceos.apps import store
    store.save("jellyfin", "services:\n  web:\n    image: nginx\n")
    sign_in(page)
    find = page.locator(".find input")
    find.press_sequentially("s")
    assert not page.locator(".found").is_visible()                    # pas vanaf twee letters
    find.press_sequentially("har")
    page.wait_for_selector(".found a.active:has-text('Shares')")
    find.press("Enter")
    page.wait_for_selector("text=Nog geen shares")
    assert find.input_value() == "" and not page.locator(".found").is_visible()
    find.fill("jell")
    page.click(".found a:has-text('jellyfin')")                       # zonder poort: de instellingen van de app
    page.wait_for_selector("h1:has-text('jellyfin')")
    find.fill("zzzz")
    page.wait_for_selector("text=Niets gevonden")
    find.press("Escape")
    assert not page.locator(".found").is_visible()


def test_formulier_staat_recht_onder_elkaar(page):
    """Compose boven, formulier eronder; elke soort regel gebruikt dezelfde kolommen."""
    sign_in(page)
    paste_new(page, SNATCH)
    box = lambda s: page.locator(s).first.bounding_box()
    code, first = box("textarea[name=compose]"), box("[data-key='sabnzbd|image']")
    assert first["y"] > code["y"] + code["height"] and abs(first["x"] - code["x"]) < 1
    left = [box(f"[data-key='sabnzbd|{key}']")["x"] for key in ("image", "ports|0|host", "environment|0|key")] + [box(".host")["x"]]
    right = [box(f"[data-key='sabnzbd|{key}']")["x"] for key in ("restart", "ports|0|container", "volumes|0|container", "environment|0|value")]
    bins = page.eval_on_selector_all(".row2 [aria-label='Regel verwijderen']", "els => els.map(e => Math.round(e.getBoundingClientRect().right))")
    assert max(left) - min(left) < 1 and max(right) - min(right) < 1 and len(set(bins)) == 1, (left, right, bins)


def test_rechtsklikken_op_een_app(page):
    from glanceos.apps import store
    store.save("een", "services:\n  web:\n    image: nginx\n")
    sign_in(page)
    page.goto(page.base + "#/apps")
    page.locator("[data-app=een]").click(button="right")
    page.wait_for_selector(".menu :text-is('Bewerken')")
    page.keyboard.press("Escape")
    page.wait_for_selector(".menu", state="detached")
    # ook als Escape komt op hetzelfde moment dat het menu opengaat
    page.wait_for_selector(".menu", state="detached")
    page.evaluate("""() => { document.querySelector("[data-app=een] [aria-label=Meer]").click();
        dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); }""")
    page.wait_for_selector(".menu", state="detached")


def test_logo_heeft_ruimte_in_zijn_vakje(page):
    """Het vakje is even breed als hoog en rondom het logo blijft overal een zesde vrij."""
    from glanceos.apps import store
    for name in ("met", "zonder"):
        store.save(name, f"services:\n  {name}:\n    image: nginx\n    ports: ['8081:80']\n")
    store.save_logo("met", bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000"
                                         "1f15c4890000000d49444154789c6360f8cfc0f01f0005000201ff5b3e2b5b0000000049454e44ae426082"))
    sign_in(page)
    page.goto(page.base + "#/apps")
    page.wait_for_selector("[data-app=met] img.logo")
    size = "e => { const s = getComputedStyle(e), p = parseFloat(s.paddingLeft); return [e.offsetWidth, e.offsetHeight, e.offsetWidth - 2 * p]; }"
    for width, box in ((1440, 72), (390, 66)):
        page.set_viewport_size({"width": width, "height": 850})
        assert page.locator("[data-app=met] .logo").evaluate(size) == [box, box, box * 2 / 3]
        assert page.locator("[data-app=zonder] .logo").evaluate(size)[:2] == [box, box]
        dot, more = page.locator("[data-app=met] .dot").bounding_box(), page.locator("[data-app=met] .bare svg").bounding_box()
        assert width < 760 or more["x"] >= dot["x"] + dot["width"], (dot, more)   # het bolletje en de puntjes raken elkaar niet


def test_actieve_app_heeft_geen_bolletje(page):
    from glanceos.apps import store
    for name in ("draait", "staat"):
        store.save(name, f"services:\n  web:\n    image: nginx\n")
    page.server.fake.containers["draait"] = ["web"]
    sign_in(page)
    page.goto(page.base + "#/apps")
    page.wait_for_selector("[data-app=staat] .dot")
    assert page.locator("[data-app=draait]").get_attribute("class") == "tile aan"
    assert page.locator(".tile .dot").count() == 1


def test_tekst_wordt_niet_samengeperst_op_een_telefoon(page, monkeypatch):
    """Passen de knoppen niet naast de tekst, dan komen ze eronder."""
    from glanceos.system import selfupdate
    monkeypatch.setattr(selfupdate, "state", lambda *_: {"current": "0.9.2", "new": None, "older": ["0.9.1"], "previous": "0.9.1", "problem": ""})
    sign_in(page)
    for width in (390, 320):
        page.set_viewport_size({"width": width, "height": 800})
        for address, words in (("updates", "Terug naar een oudere versie"), ("schijven/sdb", "Schijf laten slapen")):
            page.goto(page.base + "#/" + address)
            text = page.locator(".line .text", has_text=words)
            assert text.bounding_box()["width"] >= 160, (width, address)


def test_menu_van_een_app_wacht_op_de_gegevens(page):
    from glanceos.apps import store
    store.save("demo", "services:\n  web:\n    image: nginx\n")
    sign_in(page)
    held = []
    page.route("**/api/apps", lambda route: held.append(route))     # de gegevens komen nog niet
    page.goto(page.base + "#/app/demo")
    button = page.locator("header [aria-label=Meer]")
    button.wait_for()
    assert button.is_disabled()
    while not held:
        page.wait_for_timeout(50)
    for route in held:
        route.continue_()
    page.unroute("**/api/apps")
    button.click()
    page.wait_for_selector(".menu :text-is('Compose downloaden')")

