"""Een geweigerd logo mag geen half toegevoegde app achterlaten."""
import base64
import pytest
from glanceos.apps import store
from glanceos.compose import edit, model
from glanceos.core.errors import Fout
from glanceos.web import routes_apps


class Verzoek:
    def __init__(self, **body):
        self.body = body

    def get(self, key, default=None):
        return self.body.get(key, default)

    def text(self, key, default=""):
        return str(self.body.get(key, default) or "")


@pytest.mark.parametrize("logo", ["data:image/png;base64,@@", "data:image/bmp;base64," + base64.b64encode(b"BMxx").decode()])
def test_verkeerd_logo_bewaart_de_app_niet(root, logo):
    with pytest.raises(Fout):
        routes_apps.save(Verzoek(name="demo", text="services:\n  web:\n    image: nginx\n", new=True, logo=logo))
    assert not store.exists("demo")


def test_vraagteken_in_een_regel_met_accolades_blijft_staan():
    result, _ = edit.apply("services:\n  web: {image: nginx, environment: {A: b}}\n",
                           {"op": "set", "service": "web", "section": "environment", "index": 0, "part": "key", "value": "?x"})
    assert model.form(result)["services"][0]["environment"][0]["key"] == "?x"
