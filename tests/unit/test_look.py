"""Kleurenthema, en een back-up van glassOS inlezen."""
import pytest
from glanceos.apps import backup
from glanceos.core import store
from glanceos.core.errors import Fout
from glanceos.system import look


def test_blauw_is_de_standaard_en_een_keuze_blijft(root):
    assert look.current() == "blauw"
    look.choose("petrol")
    assert look.current() == "petrol"


def test_onbekend_thema(root):
    with pytest.raises(Fout):
        look.choose("lavendel")
    store.set_config(kleur="lavendel")                              # bijvoorbeeld van een andere versie
    assert look.current() == "blauw"


def test_backup_van_glassos_wordt_gelezen(root):
    result = backup.restore({"soort": "glassos-backup", "formaat": 2, "apps": [
        {"name": "demo", "compose": "services:\n  web:\n    image: nginx\n", "meta": {"actief": False, "vast": True}}]})
    assert "App demo" in result["done"]
