#!/bin/bash
# Abre la base de AWS (RDS, privada) en pgweb: http://127.0.0.1:8082, solo lectura.
# RDS no tiene IP pública ni acepta conexiones desde Internet: se llega por un túnel SSH que pasa
# por la EC2 del backend (la única que el grupo de seguridad de la base deja entrar).
#   deploy/u3/ver_bd_aws.sh        (Ctrl+C cierra pgweb y el túnel)
# Requiere pgweb en ~/.local/share/pgweb/pgweb (o en la variable PGWEB).
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
# shellcheck disable=SC1091
source "$DIR/estado.env"
PGWEB="${PGWEB:-$HOME/.local/share/pgweb/pgweb}"
K="$HOME/.ssh/pnk-u3.pem"
OPC=(-i "$K" -o UserKnownHostsFile="$HOME/.ssh/known_hosts_pnk_u3" -o StrictHostKeyChecking=yes)
PUERTO_LOCAL=55433
[ -x "$PGWEB" ] || { echo "No encuentro pgweb en $PGWEB" >&2; exit 1; }

# La URL de la cuenta dueña vive solo en el servidor; se lee en el momento y no se guarda en disco
URL=$(ssh "${OPC[@]}" "ubuntu@$BACK_IP" "sudo sed -n \"s/^DATABASE_URL_MIGRACION='\\(.*\\)'\$/\\1/p\" /etc/pnk/migracion.env")
[ -n "$URL" ] || { echo "No pude leer la conexión en el backend" >&2; exit 1; }
# Por el túnel el nombre del servidor es 127.0.0.1: se mantiene TLS (sslmode=require) sin verificar el nombre
URL_LOCAL=$(echo "$URL" | sed -E "s#@[^:/]+:5432/#@127.0.0.1:$PUERTO_LOCAL/#; s#\?.*#?sslmode=require#")

ssh "${OPC[@]}" -o ExitOnForwardFailure=yes -N -L "$PUERTO_LOCAL:$BD_HOST:5432" "ubuntu@$BACK_IP" &
TUNEL=$!
trap 'kill $TUNEL 2>/dev/null' EXIT
for i in $(seq 1 20); do (exec 3<>"/dev/tcp/127.0.0.1/$PUERTO_LOCAL") 2>/dev/null && break; sleep 1; done
echo "Base de AWS ($BD_HOST) en http://127.0.0.1:8082 (solo lectura). Ctrl+C para cerrar."
"$PGWEB" --bind 127.0.0.1 --listen 8082 --readonly --skip-open --url "$URL_LOCAL"
