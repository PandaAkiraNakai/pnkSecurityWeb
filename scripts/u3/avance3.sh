#!/bin/bash
# Avance 3 · recorrido completo contra la API desplegada: comentario y pedido guardados y vueltos a
# consultar, y los rechazos (400, 401, 403, 404). Muestra cada petición con su código HTTP y, al
# final, si cada una respondió lo esperado. La cookie de sesión no se imprime.
#   CURL_CA_BUNDLE=certificado.pem scripts/u3/avance3.sh https://pnk-alb-....elb.amazonaws.com
set -uo pipefail
BASE="${1:-http://127.0.0.1:3000}"
CLAVE="${PNK_CLAVE_PRUEBA:-Pnk-Prueba-2026}"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
A="$TMP/alondra"; B="$TMP/bruno"; J='Content-Type: application/json'; FALLOS=0

paso() { echo; echo "## $1"; }
pedir() { # pedir CODIGO_ESPERADO ETIQUETA curl-args...
  local esperado="$1" etiqueta="$2" codigo marca; shift 2
  codigo=$(curl -s --max-time 20 -o "$TMP/r" -w '%{http_code}' "$@")
  if [ "$codigo" = "$esperado" ]; then marca=OK; else marca="ERROR (esperado $esperado)"; FALLOS=$((FALLOS + 1)); fi
  printf '%-56s HTTP %s %s  %s\n' "$etiqueta" "$codigo" "$marca" "$(head -c 260 "$TMP/r")"
}
campo() { node -e 'let v=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));for(const k of process.argv[2].split("."))v=v?.[k];console.log(v)' "$TMP/r" "$1"; }
comprobar() { # comprobar ETIQUETA OBTENIDO ESPERADO
  if [ "$2" = "$3" ]; then echo "   $1: $2 OK"; else echo "   $1: $2 ERROR (esperado $3)"; FALLOS=$((FALLOS + 1)); fi
}

echo "# Avance 3 · $(date '+%d/%m/%Y %H:%M:%S %z') · $BASE"
paso "D01 Estado y versión publicada"
pedir 200 "GET /api/health" "$BASE/api/health"
pedir 200 "GET /api/restaurantes" "$BASE/api/restaurantes"

paso "D02 Sin sesión: 401"
pedir 401 "GET pedido sin sesión" "$BASE/api/restaurantes/1/pedido"
pedir 401 "PUT plato sin sesión" -X PUT -H "$J" -d '{"cantidad":1}' "$BASE/api/restaurantes/1/pedido/items/5"
pedir 401 "POST comentario sin sesión" -X POST -H "$J" -d '{"texto":"hola"}' "$BASE/api/restaurantes/1/comentarios"

paso "D03 Inicio de sesión"
pedir 401 "POST login con clave incorrecta" -X POST -H "$J" -d '{"email":"bruno@pnk.test","password":"incorrecta"}' "$BASE/api/auth/login"
pedir 200 "POST login Alondra" -c "$A" -X POST -H "$J" -d "{\"email\":\"alondra@pnk.test\",\"password\":\"$CLAVE\"}" "$BASE/api/auth/login"
pedir 200 "POST login Bruno" -c "$B" -X POST -H "$J" -d "{\"email\":\"bruno@pnk.test\",\"password\":\"$CLAVE\"}" "$BASE/api/auth/login"

paso "D04 Comentario: se guarda y se vuelve a consultar"
TEXTO="Comentario del avance 3 $(date +%H:%M:%S)"
pedir 400 "POST comentario vacío" -b "$A" -X POST -H "$J" -d '{"texto":"  "}' "$BASE/api/restaurantes/1/comentarios"
pedir 400 "POST comentario de 501 caracteres" -b "$A" -X POST -H "$J" -d "{\"texto\":\"$(printf 'a%.0s' $(seq 501))\"}" "$BASE/api/restaurantes/1/comentarios"
pedir 201 "POST comentario válido (Alondra)" -b "$A" -X POST -H "$J" -d "{\"texto\":\"$TEXTO\"}" "$BASE/api/restaurantes/1/comentarios"
ID=$(campo id)
pedir 200 "GET comentarios (nueva consulta)" "$BASE/api/restaurantes/1/comentarios"
comprobar "aparece el comentario $ID" "$(grep -c "$TEXTO" "$TMP/r")" 1
pedir 403 "PUT comentario de Alondra como Bruno" -b "$B" -X PUT -H "$J" -d '{"texto":"cambiado"}' "$BASE/api/comentarios/$ID"
pedir 403 "DELETE comentario de Alondra como Bruno" -b "$B" -X DELETE -H "$J" "$BASE/api/comentarios/$ID"

paso "D05 Pedido: se guarda por usuario y se vuelve a consultar"
pedir 204 "DELETE pedido (parte vacío)" -b "$A" -X DELETE -H "$J" "$BASE/api/restaurantes/1/pedido"
pedir 400 "PUT con precio puesto por el cliente" -b "$A" -X PUT -H "$J" -d '{"cantidad":2,"precio":1}' "$BASE/api/restaurantes/1/pedido/items/5"
pedir 400 "PUT cantidad 21" -b "$A" -X PUT -H "$J" -d '{"cantidad":21}' "$BASE/api/restaurantes/1/pedido/items/5"
pedir 404 "PUT plato de otro restaurante" -b "$A" -X PUT -H "$J" -d '{"cantidad":1}' "$BASE/api/restaurantes/1/pedido/items/7"
pedir 400 "POST enviar pedido vacío" -b "$A" -X POST -H "$J" -d '{}' "$BASE/api/restaurantes/1/pedido/enviar"
pedir 200 "PUT 2 x Lomo a lo pobre" -b "$A" -X PUT -H "$J" -d '{"cantidad":2}' "$BASE/api/restaurantes/1/pedido/items/5"
pedir 200 "PUT 1 x Crema de espinacas" -b "$A" -X PUT -H "$J" -d '{"cantidad":1}' "$BASE/api/restaurantes/1/pedido/items/2"
pedir 200 "GET pedido de Alondra (nueva consulta)" -b "$A" "$BASE/api/restaurantes/1/pedido"
comprobar "total calculado por la API" "$(campo total)" 27000
pedir 200 "GET pedido como Bruno (no ve el de Alondra)" -b "$B" "$BASE/api/restaurantes/1/pedido"
comprobar "platos que ve Bruno" "$(campo items.length)" 0
pedir 200 "POST enviar pedido" -b "$A" -X POST -H "$J" -d '{}' "$BASE/api/restaurantes/1/pedido/enviar"
PEDIDO=$(campo id)
pedir 200 "GET historial de Alondra" -b "$A" "$BASE/api/yo/pedidos"
comprobar "pedido $PEDIDO en el historial, enviado" "$(campo 0.id) $(campo 0.estado) $(campo 0.total)" "$PEDIDO enviado 27000"
pedir 200 "GET historial de Bruno" -b "$B" "$BASE/api/yo/pedidos"
comprobar "el pedido $PEDIDO no está en el de Bruno" "$(grep -c "\"id\":$PEDIDO," "$TMP/r")" 0

echo; if [ "$FALLOS" = 0 ]; then echo "RESULTADO: todo respondió lo esperado"; else echo "RESULTADO: $FALLOS comprobación(es) fallida(s)"; exit 1; fi
