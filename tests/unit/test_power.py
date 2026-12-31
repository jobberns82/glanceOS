"""Uitgesteld opstarten met de wekker van het moederbord."""
import datetime
import pytest
from glanceos.core.errors import Fout
from glanceos.system import power


@pytest.fixture
def clock(root):
    folder = root.path / "sys/class/rtc/rtc0/device/power"
    folder.mkdir(parents=True)
    (folder / "wakeup").write_text("enabled\n")
    alarm = root.path / "sys/class/rtc/rtc0/wakealarm"
    alarm.write_text("")
    return type("Klok", (), {"alarm": alarm, "wakeup": folder / "wakeup", "calls": root.fake.calls})


def test_alleen_als_het_moederbord_het_kent(root):
    assert not power.can_wake()
    with pytest.raises(Fout, match="kan niet vanzelf"):
        power.act("later", "07:00")
    assert not any("poweroff" in c for c in root.fake.calls)


def test_wekker_mag_de_server_niet_aanzetten(clock):
    assert power.can_wake()
    clock.wakeup.write_text("disabled\n")
    assert not power.can_wake()


def test_eerst_de_wekker_dan_pas_uit(clock):
    later = (datetime.datetime.now() + datetime.timedelta(hours=2)).strftime("%H:%M")
    power.act("later", later)
    assert clock.alarm.read_text().startswith("+") and 7000 < int(clock.alarm.read_text()) <= 7200
    assert clock.calls[-1] == ["systemctl", "--no-block", "poweroff"]


@pytest.mark.parametrize("failure", [OSError(16, "Device or resource busy"), None])
def test_geweigerde_wekker_laat_de_server_aan(clock, monkeypatch, failure):
    def write(self, text):
        if failure:
            raise failure
    monkeypatch.setattr(type(clock.alarm), "write_text", write)
    later = (datetime.datetime.now() + datetime.timedelta(hours=2)).strftime("%H:%M")
    with pytest.raises(Fout, match="blijft aan"):
        power.act("later", later)
    assert not any("poweroff" in c for c in clock.calls)


def test_eerstvolgende_moment():
    now = datetime.datetime(2026, 12, 31, 22, 30)
    assert power.seconds_until("23:00", now) == 30 * 60
    assert power.seconds_until("07:00", now) == 8.5 * 3600
    assert power.seconds_until("22:30", now) == 24 * 3600
    for wrong in ("22:33", "", "7:00", "24:00", "07:00; reboot"):
        with pytest.raises(Fout):
            power.seconds_until(wrong, now)
