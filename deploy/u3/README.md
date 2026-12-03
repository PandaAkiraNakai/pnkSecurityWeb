# Despliegue en AWS y Jenkins

Scripts para levantar la infraestructura en el Learner Lab de AWS (us-east-1) y la entrega continua
del frontend y del backend con Jenkins. Todos se pueden volver a correr: solo crean o cambian lo que falta.

## Arquitectura

El diagrama está en [`docs/u3/diagramas/01_despliegue_aws.svg`](../../docs/u3/diagramas/01_despliegue_aws.svg).

| Recurso | Dónde | Qué hace |
| --- | --- | --- |
| `pnk-alb` | Subredes públicas `pnk-publica-a` (10.30.1.0/24) y `pnk-publica-b` (10.30.2.0/24) | HTTPS 443 (TLS 1.2/1.3); `/api/*` va a `pnk-tg-backend` y el resto a `pnk-tg-frontend`; el 80 redirige a 443 |
| `pnk-frontend` | EC2 10.30.1.20 (t3.micro) | Nginx sirve `/var/www/pnk/current`; estado en `/healthz` |
| `pnk-backend` | EC2 10.30.1.30 (t3.micro) | API Express como servicio `pnk-api`, puerto 3000; estado en `/api/health` (consulta la base) |
| `pnk-bd` | RDS PostgreSQL 18 en `pnk-privada-a` y `pnk-privada-b` (sin ruta a Internet) | Sin acceso público, cifrada, respaldo diario; la API exige TLS y verifica su certificado |
| `pnk-jenkins` | EC2 10.30.1.10 (t3.small, IP elástica) | Jenkins en 127.0.0.1:8080; consulta GitHub cada 2 minutos |

| Grupo de seguridad | Entrada permitida |
| --- | --- |
| `pnk-alb` | 443 y 80 desde Internet |
| `pnk-frontend` | 80 desde `pnk-alb`, `pnk-jenkins` y la IP de administración; 22 desde `pnk-jenkins` y la IP de administración |
| `pnk-backend` | 3000 solo desde `pnk-alb`; 22 desde `pnk-jenkins` y la IP de administración |
| `pnk-bd` | 5432 solo desde `pnk-backend` |
| `pnk-jenkins` | 22 solo desde la IP de administración |

Todas las EC2 usan Ubuntu Server 26.04 LTS, IMDSv2 obligatorio, disco cifrado, perfil
`LabInstanceProfile` (permite Session Manager como respaldo) y actualizaciones de seguridad automáticas.

## Pasos

```bash
deploy/u3/infra.sh                 # red, grupos de seguridad, EC2, RDS e IP elástica de Jenkins
source deploy/u3/estado.env        # ids e IP (archivo local, no se versiona)
ssh -i ~/.ssh/pnk-u3.pem ubuntu@$FRONT_IP   'sudo bash -s' < deploy/u3/servidor_frontend.sh
ssh -i ~/.ssh/pnk-u3.pem ubuntu@$JENKINS_IP 'sudo bash -s' < deploy/u3/servidor_jenkins.sh
# backend: BD_HOST y la contraseña maestra se pasan como dice el encabezado de servidor_backend.sh
deploy/u3/balanceador.sh           # ALB, grupos de destino, certificado y oyentes
deploy/u3/configurar_jenkins.sh    # claves de despliegue, huellas verificadas, Jenkins, credenciales y trabajo
```

Después de iniciar el laboratorio (que detiene RDS y las EC2 y cambia las IP): `deploy/u3/encender.sh`.
Inicia lo detenido, autoriza la IP actual (quita las anteriores) y espera a que los dos destinos estén sanos.

Para entrar a Jenkins: `deploy/u3/abrir_jenkins.sh` y abrir http://localhost:8080 (usuario `admin`; el archivo
`~/.ssh/pnk-u3-jenkins-admin.txt` guarda `admin:contraseña`).

## Credenciales y secretos

| Qué | Dónde vive |
| --- | --- |
| Clave SSH de administración (`pnk-u3`) | Solo en el equipo de administración (`~/.ssh/pnk-u3.pem`, permisos 600) |
| Claves de despliegue (ed25519, una por servidor) | Privada: solo en Jenkins Credentials (`pnk-frontend-ssh` y `pnk-backend-ssh`); se borra de la cuenta ubuntu al guardarla. Pública: en `authorized_keys` del usuario `deploy` con `restrict` |
| Identidad de cada servidor | `known_hosts` del usuario `jenkins`, con la huella comparada entre `ssh-keyscan` y la leída en el servidor |
| Contraseñas de `pnk_app` y `pnk_owner`, y clave de la sesión | Generadas en el backend: `/etc/pnk/api.env` (root:pnk-api, 640) y `/etc/pnk/migracion.env` (root:deploy, 640) |
| Contraseña del administrador de Jenkins | Aleatoria, en `/var/lib/jenkins/.pnk_admin` (600, usuario jenkins) y en el equipo de administración |

El usuario `deploy` no tiene contraseña. En el frontend no tiene sudo y solo es dueño de `/var/www/pnk`; en el
backend es dueño de `/opt/pnk` y su único sudo es reiniciar y consultar `pnk-api`.

## Pipeline (`Jenkinsfile`)

Obtener código → Instalar (`npm ci` en backend y frontend) → Probar (tipos y pruebas del backend;
lint y pruebas del frontend) → Construir (Vite y tsc; `dist/version.txt` con el commit) → Publicar backend
(rsync a `/opt/pnk/releases/<commit>`, migraciones con la cuenta dueña, cambio del enlace `current` y reinicio
de `pnk-api`) → Publicar frontend (rsync a `/var/www/pnk/releases/<commit>` y cambio de `current`) → Comprobar
(`/healthz` por la red privada; por el ALB, `version.txt` y `/api/health` deben informar el commit construido).

Si una prueba falla, las etapas siguientes se omiten: nada se copia y el sitio sigue con la versión
anterior.

### Ambientes

| Ambiente | Dónde | Qué se comprueba |
| --- | --- | --- |
| Desarrollo | Equipo de cada integrante (Vite, API local, PostgreSQL en Docker) | Pruebas antes de cada commit |
| QA | Espacio de trabajo de Jenkins, con el commit exacto | Instalación reproducible con `npm ci`, pruebas y compilación |
| Producción (evaluación) | `pnk-frontend` y `pnk-backend` detrás de `pnk-alb` | Recibe el despliegue; `version.txt` y `/api/health` por HTTPS |

### Volver a una versión anterior

Las 5 últimas versiones quedan en `/var/www/pnk/releases/`. Para volver a una:

```bash
ssh deploy@10.30.1.20 'ls -1t /var/www/pnk/releases'          # desde Jenkins
ssh deploy@10.30.1.20 'ln -sfn /var/www/pnk/releases/<commit> /var/www/pnk/current'
```

O revertir el commit en Git y dejar que Jenkins publique de nuevo.
