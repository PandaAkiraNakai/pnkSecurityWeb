#!/bin/bash
# Deja el sistema operativo después de iniciar el Learner Lab (al cerrarse, el laboratorio detiene
# las EC2 y RDS y cambia las IP públicas). Se puede correr varias veces.
#   deploy/u3/encender.sh
# 1. Inicia RDS y las EC2 si están detenidas.
# 2. infra.sh: autoriza la IP actual para administrar y actualiza las IP públicas en estado.env.
# 3. Actualiza known_hosts: acepta la IP nueva solo si el servidor presenta una clave ya conocida.
# 4. Espera a que los dos destinos del balanceador estén sanos y muestra la versión publicada.
set -euo pipefail
export AWS_PROFILE="${AWS_PROFILE:-academy}" AWS_REGION="${AWS_REGION:-us-east-1}" AWS_PAGER=""
DIR="$(cd "$(dirname "$0")" && pwd)"
KH="$HOME/.ssh/known_hosts_pnk_u3"
ALB_CERT="$HOME/.ssh/pnk-u3-alb/certificado.pem"
log() { printf '\033[1m==>\033[0m %s\n' "$*" >&2; }

aws sts get-caller-identity >/dev/null 2>&1 || { echo "Credenciales vencidas: inicia el lab y pega las nuevas en ~/.aws/credentials (perfil $AWS_PROFILE)" >&2; exit 1; }
# shellcheck disable=SC1091
source "$DIR/estado.env"

estado_bd() { aws rds describe-db-instances --db-instance-identifier pnk-bd --query 'DBInstances[0].DBInstanceStatus' --output text; }
E1=$(estado_bd); log "RDS pnk-bd: $E1"
while [ "$E1" = stopping ]; do sleep 20; E1=$(estado_bd); done
[ "$E1" = stopped ] && { log "Iniciando RDS (tarda unos 5 a 10 minutos)"; aws rds start-db-instance --db-instance-identifier pnk-bd >/dev/null; }

DETENIDAS=$(aws ec2 describe-instances --instance-ids "$JENKINS" "$FRONT" "$BACK" \
  --query 'Reservations[].Instances[?State.Name==`stopped`].InstanceId' --output text)
# shellcheck disable=SC2086
[ -n "$DETENIDAS" ] && { log "Iniciando EC2: $DETENIDAS"; aws ec2 start-instances --instance-ids $DETENIDAS >/dev/null; }

"$DIR/infra.sh"
# shellcheck disable=SC1091
source "$DIR/estado.env"

for ip in "$JENKINS_IP" "$FRONT_IP" "$BACK_IP"; do
  ssh-keygen -F "$ip" -f "$KH" >/dev/null 2>&1 && continue
  clave=""
  for _ in 1 2 3 4 5 6; do clave=$(ssh-keyscan -T 8 -t ed25519 "$ip" 2>/dev/null | awk '{print $2" "$3}'); [ -n "$clave" ] && break; sleep 10; done
  if [ -n "$clave" ] && grep -qF "$clave" "$KH"; then
    echo "$ip $clave" >> "$KH"; log "known_hosts: $ip presenta una clave ya conocida, agregada"
  else
    log "known_hosts: $ip NO presenta una clave conocida (revísalo antes de conectarte)"
  fi
done

log "Esperando a que los dos destinos estén sanos"
salud() { aws elbv2 describe-target-health --target-group-arn "$1" --query 'TargetHealthDescriptions[0].TargetHealth.State' --output text; }
for _ in $(seq 60); do
  F=$(salud "$TG_FRONT"); B=$(salud "$TG_BACK")
  [ "$F" = healthy ] && [ "$B" = healthy ] && break
  sleep 15
done
echo "  Frontend: $F · Backend: $B · RDS: $(estado_bd)"
echo "  Sitio:    https://$ALB_DNS/"
echo "  version.txt: $(curl -s --max-time 10 --cacert "$ALB_CERT" "https://$ALB_DNS/version.txt")"
echo "  API:         $(curl -s --max-time 10 --cacert "$ALB_CERT" "https://$ALB_DNS/api/health")"
[ "$F" = healthy ] && [ "$B" = healthy ]
