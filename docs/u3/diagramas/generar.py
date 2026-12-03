#!/usr/bin/env python3
"""Genera los cinco diagramas de la entrega (SVG). Uso: python3 docs/u3/diagramas/generar.py
El modelo físico se dibuja desde esquema.txt: columnas leídas de information_schema en una base
con db/migraciones aplicadas (tabla|columna|tipo|admite nulo)."""
import os
from html import escape
AQUI = os.path.dirname(os.path.abspath(__file__))
TINTA, GRIS, AZUL, NARANJA, VERDE, ROJO = '#1d2330', '#5b6474', '#1f5fbf', '#c4610a', '#1b7f3b', '#b3261e'

K = 1.18  # escala de la letra: legible al imprimir en una página horizontal

class D:
    def __init__(s, w, h, titulo, sub):
        s.w, s.h, s.o, s.fin = w, h, [], []
        s.t(30, 40, titulo, 26, negrita=True); s.t(30, 66, sub, 15, color=GRIS)
    def t(s, x, y, txt, tam=14, color=TINTA, negrita=False, ancla='start', mono=False, encima=False, fondo=False):
        tam = round(tam * K, 1)
        f = 'DejaVu Sans Mono, monospace' if mono else 'Noto Sans, Arial, sans-serif'
        ancho = len(txt) * tam * (0.6 if mono else 0.56)
        x0 = x - (ancho / 2 if ancla == 'middle' else ancho if ancla == 'end' else 0)
        if x0 < 0 or x0 + ancho > s.w + 10: print('texto fuera del lienzo:', txt)
        l = s.fin if encima else s.o
        if fondo:
            af = len(txt) * tam * 0.52; xf = x - (af / 2 if ancla == 'middle' else af if ancla == 'end' else 0)
            l.append(f'<rect x="{xf-3:.0f}" y="{y-tam:.0f}" width="{af+6:.0f}" height="{tam+6:.0f}" fill="#fff" opacity=".94"/>')
        l.append(f'<text x="{x}" y="{y}" font-family="{f}" font-size="{tam}" fill="{color}" text-anchor="{ancla}"{" font-weight=\"600\"" if negrita else ""}>{escape(txt)}</text>')
    def rect(s, x, y, w, h, relleno='#fff', borde=TINTA, trazo=1.6, dash='', r=8):
        s.o.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{relleno}" stroke="{borde}" stroke-width="{trazo}"{f" stroke-dasharray=\"{dash}\"" if dash else ""}/>')
    def grupo(s, x, y, w, h, nombre, color=GRIS, relleno='none'):
        s.rect(x, y, w, h, relleno, color, 1.6, '7 5', 10); s.t(x + 14, y + 24, nombre, 15, color, True)
    def caja(s, x, y, w, h, titulo, lineas=(), relleno='#fff', borde=TINTA, tam=13.5, mono=False):
        s.rect(x, y, w, h, relleno, borde)
        s.t(x + 12, y + 26, titulo, 15.5, TINTA, True)
        for i, l in enumerate(lineas):
            yy = y + 50 + i * (tam * K + 5.5)
            if len(l) * tam * K * (0.6 if mono else 0.5) > w - 18: print('línea ancha:', titulo, '|', l)
            if yy > y + h - 5: print('caja corta:', titulo, '|', l)
            s.t(x + 12, yy, l, tam, '#2d3442', mono=mono)
    def flecha(s, pts, color=TINTA, txt='', en=None, dash='', ancla='middle', doble=False, tam=13, fondo=True):
        p = ' '.join(f'{a},{b}' for a, b in pts); k = color[1:]
        s.o.append(f'<polyline points="{p}" fill="none" stroke="{color}" stroke-width="2.2" marker-end="url(#m{k})"{f" marker-start=\"url(#n{k})\"" if doble else ""}{f" stroke-dasharray=\"{dash}\"" if dash else ""}/>')
        if txt:
            x, y = en or ((pts[0][0] + pts[-1][0]) / 2, (pts[0][1] + pts[-1][1]) / 2 - 6)
            s.t(x, y, txt, tam, color, True, ancla, encima=True, fondo=fondo)
    def guardar(s, nombre):
        m = ''
        for c in (TINTA, GRIS, AZUL, NARANJA, VERDE, ROJO):
            k = c[1:]
            m += f'<marker id="m{k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="{c}"/></marker>'
            m += f'<marker id="n{k}" viewBox="0 0 10 10" refX="1" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M10 0L0 5L10 10z" fill="{c}"/></marker>'
        open(os.path.join(AQUI, nombre), 'w').write(
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {s.w} {s.h}" width="{s.w}" height="{s.h}"><defs>{m}</defs><rect width="100%" height="100%" fill="#fff"/>' + '\n'.join(s.o + s.fin) + '</svg>\n')

# 1 · Despliegue ------------------------------------------------------------------------------
d = D(1500, 960, 'Despliegue de PNKSecurity en AWS', 'Región us-east-1 · cada capa solo acepta a la anterior (grupos de seguridad)')
d.grupo(250, 95, 1225, 780, 'VPC pnk-vpc · 10.30.0.0/16', TINTA)
d.grupo(275, 135, 760, 720, 'Subred pública pnk-publica-a · 10.30.1.0/24 (us-east-1a)', GRIS, '#f7f8fa')
d.grupo(1085, 330, 370, 330, 'Subredes privadas (sin ruta a Internet)', GRIS, '#f7f8fa')
d.caja(25, 230, 175, 90, 'Usuario', ['Navegador', 'HTTPS'], '#e7eefc', AZUL)
d.caja(25, 540, 175, 140, 'Administración', ['Solo IP autorizada', '22: las tres EC2', '80: pnk-frontend', 'Jenkins: túnel SSH'], '#f3f4f7', GRIS)
d.caja(25, 730, 175, 110, 'GitHub', ['PandaAkiraNakai/', 'pnkSecurityWeb'], '#fff0e0', NARANJA)
d.caja(300, 190, 250, 215, 'pnk-alb (balanceador)', ['443 HTTPS, TLS 1.2 y 1.3', '80 solo redirige a 443', '/api/*  → pnk-tg-backend', 'resto   → pnk-tg-frontend', 'Certificado en ACM', 'También en pnk-publica-b', '10.30.2.0/24 (us-east-1b)'], '#e7eefc', AZUL)
d.caja(670, 180, 320, 120, 'pnk-frontend · 10.30.1.20', ['EC2 · Nginx puerto 80', 'React en /var/www/pnk/current', 'Estado: /healthz'])
d.caja(670, 400, 320, 145, 'pnk-backend · 10.30.1.30', ['EC2 · Express puerto 3000', 'Servicio systemd pnk-api', 'Secretos en /etc/pnk', 'Estado: /api/health'])
d.caja(670, 680, 320, 145, 'pnk-jenkins · 10.30.1.10', ['EC2 · Jenkins en 127.0.0.1:8080', 'Trabajo pnk-u3 (Jenkinsfile)', 'Credenciales pnk-frontend-ssh', 'y pnk-backend-ssh'], '#fff0e0', NARANJA)
d.t(1100, 378, 'pnk-privada-a · 10.30.11.0/24 (us-east-1a)', 13.5, GRIS); d.t(1100, 400, 'pnk-privada-b · 10.30.12.0/24 (us-east-1b)', 13.5, GRIS)
d.caja(1110, 425, 320, 195, 'pnk-bd · PostgreSQL 18', ['RDS sin acceso público, cifrada', 'Base pnk', 'pnk_app: cuenta de la API', 'pnk_owner: migraciones', 'Respaldo diario', 'Registros en CloudWatch'], '#e8f5ec', VERDE)
d.flecha([(200, 275), (300, 275)], AZUL, '443', (250, 266))
d.flecha([(550, 240), (670, 240)], AZUL, 'HTTP 80', (610, 230))
d.flecha([(550, 370), (610, 370), (610, 450), (670, 450)], AZUL, '/api/* 3000', (612, 432))
d.flecha([(990, 490), (1110, 490)], AZUL, '5432 · TLS', (1048, 478))
d.flecha([(830, 680), (830, 545)], NARANJA, 'SSH 22 · rsync y migraciones', (830, 620))
d.flecha([(990, 740), (1015, 740), (1015, 240), (990, 240)], NARANJA, 'SSH 22 y HTTP 80', (935, 355))
d.flecha([(670, 715), (425, 715), (425, 405)], NARANJA, 'Comprobar: HTTPS 443', (425, 560))
d.flecha([(670, 785), (200, 785)], NARANJA, 'git (consulta cada 2 min)', (435, 776))
d.flecha([(200, 595), (275, 595)], GRIS, '', dash='6 4')
for i, (c, l, da) in enumerate([(AZUL, 'Tráfico de usuarios', ''), (NARANJA, 'Despliegue con Jenkins', ''), (GRIS, 'Administración', '6 4')]):
    x = 280 + i * 290; d.flecha([(x, 915), (x + 55, 915)], c, dash=da); d.t(x + 65, 920, l, 15)
d.guardar('01_despliegue_aws.svg')

# 2 · Modelo físico ---------------------------------------------------------------------------
tablas = {}
for l in open(os.path.join(AQUI, 'esquema.txt')):
    a, b, c, n = l.strip().split('|'); tablas.setdefault(a, []).append((b, c, n == 'NO'))
PK = {t: ['id'] for t in tablas}; PK['pedido_items'] = ['pedido_id', 'item_id']
FK = {'restaurantes': ['direccion_id'], 'cartas': ['restaurante_id'], 'categorias': ['carta_id'], 'items': ['categoria_id'], 'comentarios': ['restaurante_id', 'usuario_id'], 'pedidos': ['usuario_id', 'restaurante_id'], 'pedido_items': ['pedido_id', 'item_id']}
RES = {
 'restaurantes': ['UNIQUE (rut) · CHECK nombre no vacío'],
 'items': ['CHECK precio >= 0', 'CHECK puntuacion entre 0 y 5'],
 'usuarios': ['UNIQUE (email) · CHECK email en minúscula', 'CHECK nombre de 2 a 60 caracteres', "CHECK password_hash LIKE '$2%' (bcrypt)", 'CHECK intentos_fallidos >= 0'],
 'comentarios': ['CHECK texto de 1 a 500 caracteres'],
 'pedidos': ["CHECK estado IN ('abierto','enviado')", "CHECK enviado solo si estado = 'enviado'", 'UNIQUE (usuario_id, restaurante_id)', "  WHERE estado = 'abierto'", 'TRIGGER pedidos_enviado_inmutable', 'TRIGGER pedidos_envio_congelado'],
 'pedido_items': ['CHECK cantidad entre 1 y 20', 'CHECK precio >= 0', 'CHECK nombre y precio: ambos o ninguno', 'TRIGGER pedido_items_solo_abierto'],
}
POS = {'direcciones': (20, 95), 'restaurantes': (20, 315), 'cartas': (435, 95), 'categorias': (435, 375), 'items': (435, 620), 'pedidos': (850, 95), 'pedido_items': (850, 570), 'usuarios': (1265, 95), 'comentarios': (1265, 570)}
W, F = 350, 25
d = D(1635, 1145, 'Modelo físico de la base pnk (PostgreSQL 18)', 'Creado por db/migraciones/001 a 006 · PK clave primaria · FK clave foránea · * obligatorio · 1 y N: cardinalidad')
alto = {}
for t, (x, y) in POS.items():
    cols, res = tablas[t], RES.get(t, [])
    h = 34 + len(cols) * F + (len(res) * 22 + 12 if res else 4); alto[t] = h
    d.rect(x, y, W, h); d.rect(x, y, W, 30, '#e7eefc' if t in ('pedidos', 'pedido_items', 'comentarios', 'usuarios') else '#f3f4f7')
    d.t(x + 12, y + 21, t, 16, TINTA, True)
    for i, (c, tipo, nn) in enumerate(cols):
        yy = y + 50 + i * F; m = '/'.join(([ 'PK'] if c in PK[t] else []) + (['FK'] if c in FK.get(t, []) else []))
        if m: d.t(x + 10, yy, m, 11.5, ROJO if 'PK' in m else AZUL, True)
        d.t(x + 58, yy, c + ('*' if nn else ''), 14, TINTA, c in PK[t]); d.t(x + W - 10, yy, tipo, 12.5, GRIS, ancla='end', mono=True)
    if res:
        y0 = y + 40 + len(cols) * F; d.o.append(f'<line x1="{x}" y1="{y0}" x2="{x+W}" y2="{y0}" stroke="#c9ced8"/>')
        for i, r in enumerate(res): d.t(x + 12, y0 + 19 + i * 22, r, 12.3, '#2d3442')
def rel(pts, uno, muchos, borra=''):
    d.o.append('<polyline points="%s" fill="none" stroke="%s" stroke-width="2"/>' % (' '.join(f'{a},{b}' for a, b in pts), TINTA))
    d.t(*uno, '1', 15, ROJO, True, 'middle', encima=True); d.t(*muchos, 'N', 15, ROJO, True, 'middle', encima=True)
B = lambda t: POS[t][1] + alto[t]
rel([(195, B('direcciones')), (195, 315)], (212, B('direcciones') + 22), (212, 308))
rel([(370, 400), (395, 400), (395, 170), (435, 170)], (382, 393), (422, 163))
rel([(610, B('cartas')), (610, 375)], (627, B('cartas') + 22), (627, 368))
rel([(610, B('categorias')), (610, 620)], (627, B('categorias') + 22), (627, 613))
rel([(785, 660), (850, 660)], (798, 653), (836, 653))
rel([(1025, B('pedidos')), (1025, 570)], (1042, B('pedidos') + 22), (1042, 563))
rel([(1200, 170), (1265, 170)], (1250, 163), (1214, 163))
rel([(1440, B('usuarios')), (1440, 570)], (1457, B('usuarios') + 22), (1457, 563))
rel([(370, 450), (412, 450), (412, 352), (818, 352), (818, 200), (850, 200)], (382, 443), (836, 193))
rel([(110, B('restaurantes')), (110, 1115), (1440, 1115), (1440, B('comentarios'))], (127, B('restaurantes') + 22), (1457, B('comentarios') + 24))
d.t(855, 985, 'nombre y precio se congelan al enviar (006)', 13, GRIS)
d.t(855, 1012, 'schema_migraciones registra cada archivo', 13, GRIS)
d.guardar('02_modelo_fisico.svg')

# 3 · Backend ---------------------------------------------------------------------------------
d = D(1500, 1000, 'Arquitectura del backend (Express con TypeScript)', 'backend/src · server.ts lee config.ts, crea RepoPg y llama a crearApp (app.ts)')
d.grupo(25, 90, 1450, 165, '1 · Middleware global, en este orden', AZUL, '#f5f8fe')
mw = [('helmet', ['HSTS, CSP y', 'otras cabeceras']), ('no-store', ['Cache-Control']), ('Registro', ['método, ruta, estado', 'e IP; sin cuerpos']), ('Solo JSON', ['415 si no es', 'application/json']), ('express.json', ['máximo 10 kB', '400 o 413']), ('cookieParser', ['cookie', 'pnk_sesion']), ('Sesión', ['jwt.verify HS256', '(no obliga)'])]
for i, (a, b) in enumerate(mw):
    x = 40 + i * 204; d.caja(x, 130, 178, 105, a, b, '#fff', AZUL, 13)
    if i < 6: d.flecha([(x + 178, 180), (x + 204, 180)], AZUL)
d.grupo(25, 285, 1450, 235, '2 · Rutas /api (Router). Las cajas rojas pasan antes por requiereSesion: 401 sin sesión o con la cuenta desactivada', TINTA)
rt = [(40, 190, 'Salud y carta', ['GET /health', 'GET /restaurantes', 'GET /restaurantes/:id', 'GET /restaurantes/:id/', '      comentarios'], TINTA), (245, 215, 'Autenticación', ['POST /auth/login', 'POST /auth/registro', 'POST /auth/logout'], TINTA), (475, 190, 'Cuenta', ['GET /auth/yo', 'GET /yo/pedidos', 'GET /yo/comentarios'], ROJO), (680, 300, 'Comentarios', ['POST /restaurantes/:id/comentarios', 'PUT /comentarios/:id', 'DELETE /comentarios/:id'], ROJO), (995, 465, 'Pedidos (ninguna ruta recibe un id de pedido)', ['GET /restaurantes/:id/pedido', 'PUT /restaurantes/:id/pedido/items/:itemId', 'DELETE /restaurantes/:id/pedido', 'POST /restaurantes/:id/pedido/enviar'], ROJO)]
for x, w, a, b, c in rt: d.caja(x, 325, w, 175, a, b, '#fff' if c == TINTA else '#fdf1f0', c, 13)
d.grupo(25, 550, 1050, 180, '3 · Validación y lógica de negocio (app.ts)', VERDE, '#f3faf5')
lg = [('validar (zod)', ['esquemas estrictos:', 'campo extra → 400', 'ids enteros positivos', 'texto de 1 a 500']), ('Límites', ['LimitePorClave (IP)', 'FallosPorCorreo', 'Semaforo (bcrypt)', '→ 429']), ('comentarioPropio', ['404 si no existe', '403 si es de otro', '(y otra vez en', 'el WHERE)']), ('Pedido', ['usuario: la sesión', 'precio: la base', 'total: la API', 'vacío → 400'])]
for i, (a, b) in enumerate(lg): d.caja(40 + i * 258, 588, 235, 132, a, b, '#fff', VERDE, 13)
d.caja(1105, 550, 370, 180, 'Manejador de errores (último)', ['ErrorHttp → su código y {"error": …}', 'JSON mal formado → 400', 'Otros errores 4xx → Petición no válida', 'Lo demás → 500 "Error interno"', 'El detalle queda solo en el registro'], '#fdf1f0', ROJO)
d.grupo(25, 760, 1050, 215, '4 · Acceso a datos', NARANJA, '#fff9f3')
d.caja(40, 805, 260, 150, 'Repo (repo.ts)', ['Interfaz: la lógica no', 'conoce SQL', 'En las pruebas la implementa', 'test/repo-memoria.ts'], '#fff', NARANJA, 13)
d.caja(405, 805, 310, 150, 'RepoPg (repo-pg.ts)', ['Consultas parametrizadas ($1, $2…)', 'Transacciones y FOR UPDATE', 'Congela precio al enviar', 'Pool de 10 conexiones'], '#fff', NARANJA, 13)
d.caja(780, 805, 280, 150, 'PostgreSQL (pnk-bd)', ['Cuenta pnk_app', 'Permisos por columna', 'CHECK, FK y triggers', 'TLS verify-full'], '#e8f5ec', VERDE, 13)
d.caja(1105, 805, 370, 150, 'migrar.ts (lo ejecuta Jenkins)', ['Aplica db/migraciones en orden', 'Una transacción por archivo', 'Cuenta pnk_owner, aparte de la API'], '#f3f4f7', GRIS, 13)
d.flecha([(750, 255), (750, 285)]); d.flecha([(550, 520), (550, 550)]); d.flecha([(1290, 520), (1290, 550)], ROJO, 'next(error)', (1345, 541), fondo=False); d.flecha([(1075, 640), (1105, 640)], ROJO)
d.flecha([(250, 730), (250, 805)]); d.flecha([(405, 880), (300, 880)], TINTA, 'implementa', (352, 868), '5 4', fondo=False); d.flecha([(715, 880), (780, 880)], AZUL, '5432', (747, 868), fondo=False); d.flecha([(1105, 880), (1060, 880)], GRIS, dash='5 4')
d.guardar('03_backend.svg')

# 4 · Frontend --------------------------------------------------------------------------------
d = D(1500, 990, 'Arquitectura del frontend (React con TypeScript)', 'frontend/src · aplicación de una página servida por Nginx; no guarda tokens')
d.caja(40, 100, 170, 75, 'main.tsx', ['monta App'], '#f3f4f7', GRIS)
d.caja(290, 90, 520, 125, 'App.tsx', ['Estado de la sesión (api.yo) y error global (Aviso)', 'Revisa la sesión al volver a la pestaña', 'Elige la página según la ruta (Contenido)'], '#e7eefc', AZUL)
d.caja(890, 90, 270, 125, 'router.ts', ['useUbicacion, navegar,', 'useTitulo (History API)'], '#f3f4f7', GRIS)
d.caja(1205, 90, 270, 125, 'rutas.ts', ['resolverRuta, esRutaInterna', '/, /restaurante/N, /cuenta', 'QR antiguos: /?id=N'], '#f3f4f7', GRIS)
d.flecha([(210, 137), (290, 137)]); d.flecha([(810, 150), (890, 150)]); d.flecha([(810, 190), (850, 190), (850, 235), (1340, 235), (1340, 215)])
d.grupo(25, 265, 1450, 165, 'Páginas (paginas/)', AZUL, '#f5f8fe')
for x, w, a, b in [(45, 300, 'Inicio', ['Lista de restaurantes', 'carga → lista o error']), (370, 500, 'PaginaRestaurante', ['Carta, pedido y comentarios', 'carga → carta, error o NoEncontrado (404)', 'usa usePedido']), (895, 330, 'Cuenta', ['Datos, pedidos y comentarios', 'sin sesión: pide ingresar']), (1250, 205, 'NoEncontrado', ['ruta o id no válido'])]: d.caja(x, 305, w, 112, a, b, '#fff', AZUL, 13)
d.grupo(25, 465, 1450, 180, 'Componentes (components/)', VERDE, '#f3faf5')
for x, w, a, b in [(45, 205, 'Sesion', ['login y cerrar', 'sesión; abre Registro']), (270, 190, 'Registro', ['ventana con foco', 'atrapado']), (480, 210, 'CartaRestaurante', ['platos y botón', 'Agregar']), (710, 220, 'PanelPedido', ['cantidades, vaciar,', 'enviar (confirma)', 'cargando / ocupado']), (950, 220, 'Comentarios', ['publicar, editar y', 'borrar los propios;', 'texto, nunca HTML']), (1190, 265, 'Aviso · Enlace · Imagen', ['errores y éxitos;', 'enlaces internos;', 'foto con respaldo'])]: d.caja(x, 505, w, 125, a, b, '#fff', VERDE, 13)
d.flecha([(550, 215), (550, 265)]); d.flecha([(620, 430), (620, 465)]); d.flecha([(300, 215), (300, 240), (12, 240), (12, 565), (45, 565)], TINTA)
d.grupo(25, 680, 1450, 165, 'Estado y servicios', NARANJA, '#fff9f3')
d.caja(45, 720, 340, 112, 'usePedido.ts', ['null = sin cargar: no deja cambiar', 'un cambio a la vez; si falla, recarga'], '#fff', NARANJA, 12.5)
d.caja(410, 720, 255, 112, 'pedido.ts', ['cantidadAjustada', 'MAX_CANTIDAD = 20'], '#fff', NARANJA, 13)
d.caja(690, 720, 300, 112, 'validacion.ts', ['avisos inmediatos al usuario;', 'la API vuelve a validar todo'], '#fff', NARANJA, 13)
d.caja(1015, 720, 440, 112, 'api.ts (único acceso a la API)', ['fetch same-origin, siempre JSON', 'ErrorApi con código y mensaje; 401 → esSinSesion'], '#fff', NARANJA, 13)
d.flecha([(700, 645), (700, 680)]); d.flecha([(215, 832), (215, 862), (1100, 862), (1100, 832)], NARANJA)
d.caja(1015, 890, 440, 80, 'API Express · /api (por pnk-alb)', ['La sesión va en la cookie HttpOnly pnk_sesion'], '#e8f5ec', VERDE)
d.flecha([(1300, 832), (1300, 890)], AZUL, 'HTTPS', (1300, 870))
d.t(45, 905, 'Estados: cargando → resultado, vacío o error con reintento.', 14, GRIS); d.t(45, 930, 'Sesión: un 401 vuelve a App, que cierra la sesión en pantalla y muestra el aviso.', 14, GRIS)
d.guardar('04_frontend.svg')

# 5 · Secuencia -------------------------------------------------------------------------------
d = D(1500, 1290, 'Flujo integrado: armar y enviar un pedido', 'Control que se comprueba: el usuario sale de la sesión y el precio siempre de la base')
X = {'u': 110, 'r': 470, 'a': 890, 'b': 1330}
for k, n, s2 in [('u', 'Usuario', 'navegador'), ('r', 'React', 'usePedido · api.ts'), ('a', 'API Express', 'pnk-backend'), ('b', 'PostgreSQL', 'pnk-bd (pnk_app)')]:
    d.o.append(f'<line x1="{X[k]}" y1="145" x2="{X[k]}" y2="1270" stroke="{GRIS}" stroke-width="1.4" stroke-dasharray="5 5"/>')
    d.rect(X[k] - 95, 90, 190, 55, '#e7eefc' if k != 'b' else '#e8f5ec', AZUL if k != 'b' else VERDE); d.t(X[k], 113, n, 16, TINTA, True, 'middle'); d.t(X[k], 134, s2, 13, GRIS, ancla='middle')
def m(a, b, y, txt, c=TINTA, resp=False):
    d.flecha([(X[a], y), (X[b], y)], c, txt, ((X[a] + X[b]) / 2, y - 7), '6 4' if resp else '', tam=12.5, fondo=False)
def propio(k, y, txt, c=TINTA):
    d.rect(X[k] - 175, y - 18, 350, 28, '#fffbe9', '#c9a227', 1.2, r=5); d.t(X[k], y + 1, txt, 12.5, c, ancla='middle')
def banda(y, h, txt, c=GRIS, f='#fafbfc'): d.o.insert(2, f'<rect x="15" y="{y}" width="1470" height="{h}" rx="8" fill="{f}" stroke="{c}" stroke-dasharray="4 4"/>'); d.t(28, y + 20, txt, 14, c, True, encima=True, fondo=True)
banda(160, 205, '1 · Inicio de sesión')
m('u', 'r', 205, 'correo y contraseña'); m('r', 'a', 230, 'POST /api/auth/login'); propio('a', 260, 'zod · límites por IP, correo y cuenta')
m('a', 'b', 290, 'SELECT … FROM usuarios WHERE email = $1'); m('b', 'a', 315, 'password_hash', resp=True); m('a', 'r', 345, '200 · pnk_sesion (HttpOnly, Secure, Strict)', VERDE, True)
banda(380, 245, '2 · Agregar un plato (queda guardado)')
m('u', 'r', 425, 'Agregar'); m('r', 'a', 450, 'PUT /restaurantes/1/pedido/items/5 {cantidad: 2}'); propio('a', 480, 'cookie válida · requiereSesion · zod')
m('a', 'b', 510, 'SELECT … FROM usuarios WHERE id = $1 AND activo'); m('a', 'b', 540, 'BEGIN · plato en carta · INSERT pedido_items'); m('b', 'a', 570, 'platos con precio de items', resp=True); m('a', 'r', 600, '200 · pedido con el total calculado', VERDE, True)
banda(640, 270, '3 · Rechazos, también con peticiones directas sin pasar por React (no se escribe nada)', ROJO, '#fef6f5')
m('r', 'a', 690, 'sin cookie: GET /restaurantes/1/pedido', ROJO); m('a', 'r', 720, '401 · Debes iniciar sesión', ROJO, True)
m('r', 'a', 755, 'PUT … {cantidad: 2, precio: 1}', ROJO); propio('a', 783, 'zod estricto: campo no permitido', ROJO); m('a', 'r', 815, '400 · Solo se puede indicar la cantidad', ROJO, True)
m('r', 'a', 850, 'PUT … cantidad 21 o plato de otro restaurante', ROJO); m('a', 'r', 880, '400 · 404 (React muestra el mensaje en un Aviso)', ROJO, True)
banda(925, 340, '4 · Enviar y volver a consultar (persistencia)')
m('u', 'r', 970, 'Enviar (confirma el total)'); m('r', 'a', 995, 'POST /restaurantes/1/pedido/enviar {}')
m('a', 'b', 1025, 'BEGIN · SELECT pedido FOR UPDATE'); m('a', 'b', 1052, 'UPDATE pedido_items SET precio, nombre = los de items'); m('a', 'b', 1079, "UPDATE pedidos SET estado = 'enviado' · COMMIT")
d.rect(1180, 1092, 295, 28, '#fffbe9', '#c9a227', 1.2, r=5); d.t(1327, 1111, 'trigger: exige platos y precio congelado', 12.5, TINTA, ancla='middle')
m('a', 'r', 1140, '200 · pedido enviado', VERDE, True); m('u', 'r', 1170, 'recarga y abre Mi cuenta'); m('r', 'a', 1195, 'GET /api/yo/pedidos'); m('a', 'b', 1220, 'SELECT … WHERE usuario_id = $1'); m('a', 'r', 1250, '200 · el pedido sigue ahí, con su precio', VERDE, True)
d.guardar('05_secuencia_pedido.svg')
