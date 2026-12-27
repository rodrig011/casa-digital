#!/usr/bin/env bash
# Corta los videos públicos de facebook.com/RestauranteFumYim en cuadros JPG para src/clips/ (no van en el repo).
#   bash clips.sh CARPETA   (con los videos bajados y nombrados por fecha: 2026-09-11.mp4, etc.)
# Cada línea: nombre, fecha de la publicación, inicio, duración, recorte vertical, ancho final.
set -euo pipefail
V="${1:?falta la carpeta de los videos}"
cd "$(dirname "$0")"
while read -r nombre fecha ini dur y ancho; do
  rm -rf "src/clips/$nombre"; mkdir -p "src/clips/$nombre"
  ffmpeg -nostdin -v error -ss "$ini" -t "$dur" -i "$V/$fecha.mp4" -vf "fps=30,crop=720:900:0:$y,scale=$ancho:-2" -q:v 3 "src/clips/$nombre/%03d.jpg"
done <<'L'
wok 2026-09-11 26.7 3.9 220 720
calle33 2026-09-11 3.35 1.75 190 720
verduras 2026-09-11 25.35 0.9 200 360
llevar 2026-09-11 30.75 2.2 200 360
cortes 2026-12-15 0.1 3.0 60 720
fideos 2026-10-03 7.95 0.5 260 360
arroz 2026-10-03 8.95 1.2 200 360
chop 2026-10-03 10.75 1.0 200 360
costilla 2026-10-03 2.2 0.65 200 360
wantan 2026-10-05 8.05 1.3 200 360
pincho 2026-11-16 14.05 2.7 100 360
toston 2026-11-16 22.05 4.0 200 720
L
