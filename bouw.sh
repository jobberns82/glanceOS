#!/bin/sh
# Bouwt dist/glanceos_<versie>_all.deb
set -eu
cd "$(dirname "$0")"
VERSION=$(cat VERSIE)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
APP="$WORK/usr/lib/glanceos"
mkdir -p "$APP" "$WORK/DEBIAN" "$WORK/usr/lib/systemd/system" "$WORK/etc/pam.d" dist
cp -r glanceos web packaging VERSIE "$APP/"
find "$APP" -name __pycache__ -prune -exec rm -rf {} +
cp packaging/glanceos.service "$WORK/usr/lib/systemd/system/"
cp packaging/pam "$WORK/etc/pam.d/glanceos"
sed "s/@VERSION@/$VERSION/" packaging/control > "$WORK/DEBIAN/control"
cp packaging/preinst packaging/postinst packaging/prerm packaging/postrm "$WORK/DEBIAN/"
echo /etc/pam.d/glanceos > "$WORK/DEBIAN/conffiles"
chmod -R u=rwX,go=rX "$WORK"
chmod 755 "$WORK/DEBIAN/preinst" "$WORK/DEBIAN/postinst" "$WORK/DEBIAN/prerm" "$WORK/DEBIAN/postrm" "$APP/packaging/update.sh"
dpkg-deb --root-owner-group --build "$WORK" "dist/glanceos_${VERSION}_all.deb"
