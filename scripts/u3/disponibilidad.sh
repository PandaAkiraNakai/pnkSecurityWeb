#!/bin/bash
# Objetivo de servicio: el 99 % de las consultas a /api/health (que comprueba también PostgreSQL)
# responde 200 en menos de 500 ms. Toma una muestra cada 10 segundos y calcula el resultado.
# El tiempo evaluado (ms) va desde que la conexión está lista hasta el primer byte de la respuesta:
# incluye una ida y vuelta por la red y el trabajo del servicio. Aparte se anota el total con la
# apertura de TCP y TLS (total_ms), que depende de la distancia entre quien mide y us-east-1.
#   CURL_CA_BUNDLE=certificado.pem scripts/u3/disponibilidad.sh URL [MINUTOS] > resultado.txt
set -uo pipefail
BASE="${1:?Uso: disponibilidad.sh URL [MINUTOS]}"; MIN="${2:-30}"; CADA=10; MAX_MS=500; META=99
N=$((MIN * 60 / CADA)); OK=0; TOTAL=0; TIEMPOS=""
echo "# Disponibilidad · inicio $(date '+%d/%m/%Y %H:%M:%S %z') · $BASE · $N muestras cada ${CADA}s"
echo "hora,codigo,ms,total_ms,cumple"
export LC_ALL=C
INICIO=$SECONDS
for i in $(seq "$N"); do
  read -r cod pre ini seg < <(curl -s -o /dev/null --max-time 5 -w '%{http_code} %{time_pretransfer} %{time_starttransfer} %{time_total}\n' "$BASE/api/health")
  ms=$(awk -v a="$pre" -v b="$ini" 'BEGIN{printf "%d", (b-a)*1000}'); tot=$(awk -v s="$seg" 'BEGIN{printf "%d", s*1000}'); TOTAL=$((TOTAL + 1)); TIEMPOS="$TIEMPOS$ms "
  if [ "$cod" = 200 ] && [ "$ms" -lt "$MAX_MS" ]; then c=si; OK=$((OK + 1)); else c=no; fi
  echo "$(date +%H:%M:%S),$cod,$ms,$tot,$c"
  falta=$((INICIO + i * CADA - SECONDS)); [ "$i" -lt "$N" ] && [ "$falta" -gt 0 ] && sleep "$falta"
done
P95=$(tr ' ' '\n' <<< "$TIEMPOS" | grep . | sort -n | awk '{a[NR]=$1} END{i=int(NR*0.95+0.999); print a[i]}')
awk -v o="$OK" -v t="$TOTAL" -v p="$P95" -v m="$META" 'BEGIN{r=o*100/t; printf "RESULTADO: %d de %d (%.2f %%) · percentil 95: %d ms · objetivo %d %%: %s\n", o, t, r, p, m, (r>=m?"CUMPLE":"NO CUMPLE"); exit !(r>=m)}'
