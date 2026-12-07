#!/usr/bin/env python3
"""Comprueba que los diagramas usan los nombres del código, las migraciones y los scripts.
Uso: python3 docs/u3/diagramas/verificar.py"""
import os, re, sys
A = os.path.dirname(os.path.abspath(__file__)); R = os.path.abspath(os.path.join(A, '../../..'))
lee = lambda p: open(os.path.join(R, p), encoding='utf-8').read()
svg = lambda n: ' '.join(re.findall(r'<text[^>]*>([^<]*)</text>', lee('docs/u3/diagramas/' + n))).replace('&#x27;', "'").replace('&gt;', '>')
fallas = []
def exige(diag, nombres, origen):
    t = svg(diag)
    for n in nombres:
        if n not in t: fallas.append(f'{diag}: falta {n} ({origen})')
    print(f'{diag}: {len(nombres)} nombres de {origen}')
# Rutas de app.ts
rutas = re.findall(r"r\.(get|post|put|delete)\('([^']+)'", lee('backend/src/app.ts'))
t3 = svg('03_backend.svg').replace('/:id/ ', '/:id/').replace('      ', '')
t3 = re.sub(r'/:id/\s+comentarios', '/:id/comentarios', t3)
for m, ruta in rutas:
    if f'{m.upper()} {ruta}' not in t3: fallas.append(f'03_backend.svg: falta {m.upper()} {ruta}')
print(f'03_backend.svg: {len(rutas)} rutas de app.ts')
sesion = {f'{m.upper()} {x}' for m, x in re.findall(r"r\.(get|post|put|delete)\('([^']+)', requiereSesion", lee('backend/src/app.ts'))}
print('  con requiereSesion:', len(sesion))
# Esquema
mig = ''.join(lee('db/migraciones/' + f) for f in sorted(os.listdir(os.path.join(R, 'db/migraciones'))))
tablas = re.findall(r'CREATE TABLE (\w+)', mig)
exige('02_modelo_fisico.svg', tablas, 'CREATE TABLE')
exige('02_modelo_fisico.svg', [l.split('|')[1] for l in lee('docs/u3/diagramas/esquema.txt').splitlines()], 'esquema.txt')
exige('02_modelo_fisico.svg', re.findall(r'CREATE TRIGGER (\w+)', mig), 'CREATE TRIGGER')
# Frontend
comp = [f[:-4] for d in ('paginas', 'components') for f in os.listdir(os.path.join(R, 'frontend/src', d)) if f.endswith('.tsx')]
exige('04_frontend.svg', comp + [f for f in os.listdir(os.path.join(R, 'frontend/src')) if f.endswith(('.ts', '.tsx')) and not f.endswith('.d.ts')], 'frontend/src')
# AWS
inf = lee('deploy/u3/infra.sh') + lee('deploy/u3/balanceador.sh')
exige('01_despliegue_aws.svg', sorted(set(re.findall(r'\b(pnk-(?:vpc|publica-[ab]|privada-[ab]|alb|tg-\w+|jenkins|frontend|backend|bd))\b', inf)) | set(re.findall(r'10\.30\.\d+\.\d+/\d+', inf))), 'infra.sh y balanceador.sh')
exige('05_secuencia_pedido.svg', ['pnk_sesion', 'requiereSesion', 'usePedido', 'pedido_items', 'FOR UPDATE', 'Solo se puede indicar la cantidad'], 'código')
print('\n'.join(fallas) or 'OK: los diagramas coinciden'); sys.exit(bool(fallas))
