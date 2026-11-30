#!/usr/bin/env bash
# Gera o pacote .deb do LARES.
#
# O bundler do Tauri grava o UID/GID do usuário no cabeçalho "ar" do .deb,
# que só tem 6 dígitos para cada um. Usuários de domínio (AD/SSSD) têm IDs
# de 10 dígitos, o cabeçalho estoura e o dpkg acusa "mau cabeçalho de arquivo".
# Por isso deixamos o Tauri preparar os arquivos e montamos o .deb com o
# dpkg-deb, que grava tudo como root (uid/gid 0).
set -euo pipefail

cd "$(dirname "$0")/.."

npm run tauri build -- --bundles deb

DEB_DIR="src-tauri/target/release/bundle/deb"
STAGE=$(ls -d "$DEB_DIR"/LARES_*_amd64/ | head -n1)
STAGE=${STAGE%/}
OUT="$STAGE.deb"

PKG=$(mktemp -d)
trap 'rm -rf "$PKG"' EXIT

mkdir -p "$PKG/DEBIAN"
cp -a "$STAGE/data/." "$PKG/"
cp "$STAGE/control/control" "$PKG/DEBIAN/"
[ -f "$STAGE/control/md5sums" ] && cp "$STAGE/control/md5sums" "$PKG/DEBIAN/"

dpkg-deb --root-owner-group --build "$PKG" "$OUT"

echo
echo "Pacote pronto: $OUT"
echo "Para instalar: sudo apt install ./$OUT"
