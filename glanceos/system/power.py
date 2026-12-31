"""Herstarten, uitschakelen en uitgesteld opstarten.

Uitgesteld opstarten gebruikt de wekker van de klok op het moederbord, via de gewone Linux-ingang in /sys.
Of het moederbord dit ook doet als de server helemaal uit staat, is vooraf niet te meten; de pagina zegt dat erbij.
"""
import datetime
import re
import time
from ..core import log, paths, run
from ..core.errors import Fout

ALARM = "/sys/class/rtc/rtc0/wakealarm"
WAKE = "/sys/class/rtc/rtc0/device/power/wakeup"
SOONEST = 5 * 60   # seconden: afsluiten moet klaar zijn voor de wekker gaat


def can_wake():
    """Heeft de klok een wekker, en mag die de server aanzetten?"""
    try:
        return paths.p(ALARM).exists() and paths.p(WAKE).read_text().strip() == "enabled"
    except OSError:
        return False


def seconds_until(clock, now=None):
    """Seconden tot het eerstvolgende moment dat het op de server zo laat is."""
    match = re.fullmatch(r"([01]\d|2[0-3]):([0-5]\d)", clock)
    if not match:
        raise Fout("Kies een tijd")
    time.tzset()  # de tijdzone kan intussen gewijzigd zijn
    now = now or datetime.datetime.now()
    target = now.replace(hour=int(match[1]), minute=int(match[2]), second=0, microsecond=0)
    if target <= now:
        target += datetime.timedelta(days=1)
    left = round(target.timestamp() - now.timestamp())  # via de echte tijd, zodat zomer- en wintertijd kloppen
    if left < SOONEST:
        raise Fout("Kies een tijd die minstens vijf minuten later is")
    return left


def set_alarm(seconds):
    """Zet de wekker en lees hem terug. Lukt dat niet, dan gaat de server ook niet uit."""
    alarm = paths.p(ALARM)
    try:
        alarm.write_text("0")             # eerst een oude wekker weghalen, anders weigert de kernel een nieuwe
        alarm.write_text(f"+{seconds}")   # gerekend vanaf de klok zelf, dus ook goed als die op lokale tijd staat
        done = alarm.read_text().strip()
    except OSError as error:
        raise Fout(f"De wekker van het moederbord kon niet worden gezet ({error.strerror}). De server blijft aan.") from None
    if not done or done == "0":
        raise Fout("Het moederbord nam de wekker niet aan. De server blijft aan.")


def act(what, clock=""):
    """--no-block zodat het antwoord nog aankomt."""
    if what == "restart":
        verb, text = "reboot", "Server herstart"
    elif what == "shutdown":
        verb, text = "poweroff", "Server uitgeschakeld"
    elif what == "later":
        if not can_wake():
            raise Fout("Deze server kan niet vanzelf weer opstarten")
        set_alarm(seconds_until(clock))
        verb, text = "poweroff", f"Server uitgeschakeld, start weer op om {clock}"
    else:
        raise Fout("Onbekende actie")
    log.add("instellingen", text)
    run.must(["systemctl", "--no-block", verb], "Dit lukte niet")
