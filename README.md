# glanceOS

Visueel beheerpaneel voor een thuisserver met Debian 13 of Ubuntu 24.04 en nieuwer.

## Installeren (één keer)

Dit is de enige stap met een commando. Log in op de server (op het scherm of via SSH) en plak één regel.

Ubuntu:

```sh
wget -O /tmp/glanceos.deb https://github.com/jobberns82/glanceOS/releases/latest/download/glanceos.deb && sudo apt update && sudo apt install -y /tmp/glanceos.deb
```

Debian zonder `sudo`: typ eerst `su -` met het rootwachtwoord en plak dan:

```sh
wget -O /tmp/glanceos.deb https://github.com/jobberns82/glanceOS/releases/latest/download/glanceos.deb && apt update && apt install -y /tmp/glanceos.deb
```

Docker komt vanzelf mee.

## Eerste start

1. Open `http://<ip-van-de-server>:8090`.
2. Log in met je gewone Linux-account (niet `root`).
3. Kies waar de appdata komt: een schijf of de systeemschijf.
4. Klik op App toevoegen en plak een compose.

## Overstappen van glassOS

glanceOS en glassOS kunnen niet naast elkaar op één server; de installatie weigert dan. Op een schone installatie zet je
het back-upbestand van glassOS terug via Instellingen, Back-up. Koppel eerst de schijven aan. Appdata zit niet in de back-up.

## Goed om te weten

- Alleen voor thuisgebruik. Zet glanceOS niet open naar internet; HTTPS regelt een proxy.
- Ieder gewoon Linux-account met een wachtwoord kan inloggen en heeft dan volledig beheer,
  ook accounts die je alleen voor shares aanmaakt.
- Schijfbewerkingen zijn alleen met nagebootste commando's getest. Probeer ze eerst op een testschijf.

## Ontwikkelen

`pytest` draait alle tests (`GLANCEOS_BROWSERS="chromium firefox webkit"` voor alle browsers).
`GLANCEOS_DEV=1 GLANCEOS_ROOT=/tmp/glanceos python3 -m glanceos` start zonder echte schijven of Docker
(gebruiker `job`, wachtwoord `glanceos`). `./bouw.sh` maakt het pakket. Zie `ARCHITECTUUR.md`.
