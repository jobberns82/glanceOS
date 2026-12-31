"""Kleurthema van de interface. De kleuren zelf staan in web/css/theme.css; licht of donker kiest elke browser zelf."""
from ..core import store
from ..core.errors import Fout

THEMES = ("blauw", "oranje", "petrol", "paars", "magenta")


def current():
    chosen = store.config().get("kleur")
    return chosen if chosen in THEMES else THEMES[0]


def choose(theme):
    if theme not in THEMES:
        raise Fout("Dit kleurenthema bestaat niet")
    store.set_config(kleur=theme)
