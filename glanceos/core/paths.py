"""Alle paden op één plek. GLANCEOS_ROOT verplaatst alles (ontwikkeling en tests)."""
import os
from pathlib import Path

ROOT = Path(os.environ.get("GLANCEOS_ROOT", "/"))
DEV = os.environ.get("GLANCEOS_DEV") == "1"
CODE = Path(__file__).resolve().parents[2]


def p(path):
    return ROOT / str(path).lstrip("/")


def etc():
    return p("/etc/glanceos")


def data():
    return p("/var/lib/glanceos")


def apps():
    return data() / "apps"


def packages():
    return data() / "pakketten"


def web():
    return CODE / "web"


def version():
    return (CODE / "VERSIE").read_text().strip()
