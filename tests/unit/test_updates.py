"""Bijwerken en terugdraaien, met nagebootste GitHub en systemd."""
import json
import threading
import pytest
from conftest import finish
from glanceos.core import jobs, log, paths, store
from glanceos.core.errors import Fout
from glanceos.system import selfupdate


@pytest.fixture
def github(root, monkeypatch):
    def release(v):
        name = f"glanceos_{v}_all.deb"
        url = f"https://github.com/{selfupdate.REPO}/releases/download/v{v}/{name}"
        return {"tag_name": f"v{v}", "body": f"Notities {v}", "assets": [{"name": name, "browser_download_url": url}]}

    data = [release(v) for v in ("1.0.0", "1.2.0", "1.1.0")]
    monkeypatch.setattr(selfupdate, "fetch", lambda url: json.dumps(data).encode() if "api." in url else b"!<arch>\nx")
    monkeypatch.setattr(paths, "version", lambda: "1.1.0")
    selfupdate._cache[:] = [0, []]
    selfupdate._failed[:] = [0]
    return root


def started(root):
    return [c for c in root.fake.calls if c[0] == "systemd-run"]


def test_bijwerken_bewaart_vorige(github):
    assert selfupdate.state()["new"]["version"] == "1.2.0"
    selfupdate.install("1.2.0")
    assert store.config()["vorige_versie"] == "1.1.0"
    assert (paths.packages() / "glanceos_1.1.0_all.deb").is_file()
    command = started(github)[0]
    assert command[-2].endswith("update.sh") and command[-1].endswith("glanceos_1.2.0_all.deb")


def test_terugdraaien(github, monkeypatch):
    selfupdate.rollback("1.0.0")
    assert started(github)[0][-1].endswith("glanceos_1.0.0_all.deb")


def test_terugdraaien_zonder_internet(github, monkeypatch):
    """De vorige versie staat op de server; daar is GitHub niet voor nodig."""
    def weg(url):
        raise Fout("GitHub is niet bereikbaar")
    monkeypatch.setattr(selfupdate, "fetch", weg)
    paths.packages().mkdir(parents=True, exist_ok=True)
    (paths.packages() / "glanceos_1.0.0_all.deb").write_bytes(b"!<arch>")
    store.set_config(vorige_versie="1.0.0")
    state = selfupdate.state()
    assert state["previous"] == "1.0.0" and state["problem"] and not state["new"]
    selfupdate.rollback("1.0.0")
    assert started(github)[0][-1].endswith("glanceos_1.0.0_all.deb")
    with pytest.raises(Fout, match="oudere"):
        selfupdate.rollback("1.1.0")


@pytest.mark.parametrize("sleutel", ["schijf", "bestanden", "apt", "bijwerken-apps"])
def test_niet_bijwerken_tijdens_een_andere_taak(github, sleutel):
    go = threading.Event()
    job = jobs.start(sleutel, "Kopiëren", lambda job: go.wait(20))
    with pytest.raises(Fout, match="Kopiëren"):
        selfupdate.install("1.2.0")
    go.set()
    finish(job)
    assert not started(github)


def test_mislukte_update_komt_in_het_logboek(github, monkeypatch):
    selfupdate.install("1.2.0")
    selfupdate.verify()
    assert store.config()["bijwerken"]                              # nog bezig
    paths.p(selfupdate.LOG).write_text("Lezen...\nE: Geen ruimte meer op de schijf\n")
    nu = selfupdate.time.time()
    monkeypatch.setattr(selfupdate.time, "time", lambda: nu + selfupdate.PATIENCE + 1)
    selfupdate.verify()
    newest = log.read()[0]
    assert newest["niveau"] == "fout" and "1.2.0 is mislukt: E: Geen ruimte" in newest["tekst"]
    assert not store.config()["bijwerken"]


def test_gelukte_update_komt_in_het_logboek(github, monkeypatch):
    selfupdate.install("1.2.0")
    monkeypatch.setattr(paths, "version", lambda: "1.2.0")
    selfupdate.verify()
    assert log.read()[0]["tekst"] == "glanceOS is bijgewerkt naar 1.2.0" and not store.config()["bijwerken"]


def test_vorig_pakket_weg_kiest_uit_github(github):
    assert selfupdate.state()["older"] == ["1.0.0"]
    selfupdate.rollback("1.0.0")
    assert started(github)


def test_ongeldige_versie(github):
    for bad in ("9.9.9", "../../x", "1.0.0; reboot"):
        with pytest.raises(Fout):
            selfupdate.rollback(bad)
    assert not started(github)


def test_updatescript_gebruikt_apt_get():
    script = (paths.CODE / "packaging/update.sh").read_text()
    assert "apt-get install -y --allow-downgrades" in script and "dpkg -i" not in script


def test_afgebroken_download_wordt_geweigerd(root, monkeypatch):
    name = "glanceos_1.2.0_all.deb"
    url = f"https://github.com/{selfupdate.REPO}/releases/download/v1.2.0/{name}"
    data = [{"tag_name": "v1.2.0", "body": "", "assets": [{"name": name, "browser_download_url": url, "size": 5000}]}]
    monkeypatch.setattr(selfupdate, "fetch", lambda u: json.dumps(data).encode() if "api." in u else b"!<arch>\nafgebroken")
    monkeypatch.setattr(paths, "version", lambda: "1.1.0")
    selfupdate._cache[:] = [0, []]
    selfupdate._failed[:] = [0]
    with pytest.raises(Fout, match="beschadigd"):
        selfupdate.download("1.2.0")
    assert not (paths.packages() / name).exists()


def release_at(address, monkeypatch):
    name = "glanceos_1.2.0_all.deb"
    data = [{"tag_name": "v1.2.0", "body": "Notities\n\n", "assets": [{"name": name, "browser_download_url": address + name}]}]
    monkeypatch.setattr(selfupdate, "fetch", lambda u: json.dumps(data).encode() if "api." in u else b"!<arch>\nx")
    monkeypatch.setattr(paths, "version", lambda: "1.1.0")
    selfupdate._cache[:] = [0, []]
    selfupdate._failed[:] = [0]


def test_hoofdletters_in_de_naam_van_de_repo_maken_niet_uit(root, monkeypatch):
    """GitHub maakt geen verschil tussen glanceOS en glanceos, en geeft de naam terug zoals de repo is aangemaakt."""
    for repo in (selfupdate.REPO.lower(), selfupdate.REPO.upper()):
        release_at(f"https://github.com/{repo}/releases/download/v1.2.0/", monkeypatch)
        assert selfupdate.state()["new"]["notes"] == "Notities"
        assert selfupdate.download("1.2.0").is_file()
        (paths.packages() / "glanceos_1.2.0_all.deb").unlink()


def test_pakket_van_een_ander_adres_wordt_geweigerd(root, monkeypatch):
    for address in ("https://github.com/iemand/anders/releases/download/v1.2.0/", "https://example.com/jobberns82/glanceos/releases/download/", "http://github.com/jobberns82/glanceos/releases/download/"):
        release_at(address, monkeypatch)
        with pytest.raises(Fout, match="niet gevonden"):
            selfupdate.download("1.2.0")
