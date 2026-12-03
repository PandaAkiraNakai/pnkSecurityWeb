// API de PNKSecurity. Controles: validación de entradas en el servidor (zod), sesión firmada en
// cookie HttpOnly + SameSite=Strict que se vuelve a validar en la base (una cuenta desactivada
// pierde la sesión), cambios solo con JSON (bloquea formularios de otro sitio), autorización por
// dueño del recurso, bloqueo por intentos de login (por cuenta en la base, por correo y por IP),
// tope de cálculos bcrypt simultáneos, cabeceras con helmet y errores sin detalles internos.
// Pedidos: el usuario sale siempre de la sesión (ninguna ruta recibe un id de pedido) y el precio,
// siempre de la base.
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import type { Comentario, Pedido, Repo, Usuario } from './repo.js';

export interface Opciones {
  jwtSecret: string;
  cookieSecure: boolean;
  trustProxy?: number;
  version?: string;
  ahora?: () => Date;
  maxRegistrosPorVentana?: number;
  maxLoginsPorVentana?: number;
}

export const COOKIE = 'pnk_sesion';
export const MAX_INTENTOS = 5;
export const MINUTOS_BLOQUEO = 15;
// Misma respuesta para el bloqueo de una cuenta y para el de un correo que no existe: el mensaje
// no puede revelar si hay una cuenta detrás
export const MENSAJE_BLOQUEO = `Demasiados intentos fallidos con este correo. Intenta de nuevo en ${MINUTOS_BLOQUEO} minutos.`;
const DURACION_SESION_S = 2 * 60 * 60;
// Hash de relleno: si el correo no existe se compara igual, para no revelar qué cuentas existen por el tiempo de respuesta
const HASH_RELLENO = bcrypt.hashSync(randomBytes(16).toString('hex'), 12);

export const MAX_REGISTROS_POR_IP = 10;
export const MINUTOS_VENTANA_REGISTRO = 60;
export const MAX_LOGINS_POR_IP = 20;
export const MINUTOS_VENTANA_LOGIN = 15;
// bcrypt (costo 12) ocupa la CPU unos 200 ms por cálculo: con un tope de cálculos simultáneos, una
// ráfaga de logins espera su turno en vez de dejar sin CPU al resto de las peticiones
export const MAX_BCRYPT_SIMULTANEOS = 4;

// Límite simple en memoria (ventana fija por clave). Suficiente para una sola instancia de la API;
// con varias instancias habría que llevarlo a la base o a un almacén compartido.
class LimitePorClave {
  private readonly cuentas = new Map<string, { n: number; desde: number }>();
  constructor(private readonly max: number, private readonly ventanaMs: number) {}
  permitir(clave: string, ahoraMs: number): boolean {
    const c = this.cuentas.get(clave);
    if (!c || ahoraMs - c.desde >= this.ventanaMs) {
      if (this.cuentas.size > 10_000) this.cuentas.clear();
      this.cuentas.set(clave, { n: 1, desde: ahoraMs });
      return true;
    }
    c.n += 1;
    return c.n <= this.max;
  }
}

type ResultadoLogin = 'exito' | 'fallo' | null;

// Fallos seguidos por correo, EXISTA O NO la cuenta, con la misma regla que la base aplica a las
// cuentas (MAX_INTENTOS fallos → bloqueo de MINUTOS_BLOQUEO): así un correo inexistente se bloquea
// igual que uno registrado y el 429 no sirve para averiguar qué cuentas existen. Los intentos en
// curso también cuentan, para que una ráfaga en paralelo no pruebe más claves de las permitidas.
// En memoria, como LimitePorClave; el bloqueo de la cuenta en la base sigue valiendo aunque la API
// se reinicie.
class FallosPorCorreo {
  private readonly estado = new Map<string, { fallos: number; enCurso: number; hasta: number }>();
  constructor(private readonly max: number, private readonly bloqueoMs: number) {}

  /** Aparta un intento; false si el correo está bloqueado o ya tiene todos sus intentos en curso. */
  reservar(correo: string, ahoraMs: number): boolean {
    let e = this.estado.get(correo);
    if (!e) {
      if (this.estado.size > 10_000) this.purgar(ahoraMs);
      e = { fallos: 0, enCurso: 0, hasta: 0 };
      this.estado.set(correo, e);
    }
    if (e.hasta > ahoraMs || e.fallos + e.enCurso >= this.max) return false;
    e.enCurso += 1;
    return true;
  }

  /** Cierra un intento apartado: un fallo suma (y bloquea al llegar al máximo), un éxito reinicia. */
  terminar(correo: string, resultado: ResultadoLogin, ahoraMs: number): void {
    const e = this.estado.get(correo) ?? { fallos: 0, enCurso: 1, hasta: 0 };
    this.estado.set(correo, e);
    e.enCurso = Math.max(0, e.enCurso - 1);
    if (resultado === 'exito') e.fallos = 0;
    if (resultado === 'fallo') {
      e.fallos += 1;
      if (e.fallos >= this.max) { e.fallos = 0; e.hasta = ahoraMs + this.bloqueoMs; }
    }
    if (e.fallos === 0 && e.enCurso === 0 && e.hasta <= ahoraMs) this.estado.delete(correo);
  }

  // Si se acumulan demasiados correos, se olvidan los que no están bloqueados ni en uso
  private purgar(ahoraMs: number): void {
    for (const [correo, e] of this.estado) if (e.enCurso === 0 && e.hasta <= ahoraMs) this.estado.delete(correo);
    if (this.estado.size > 10_000) this.estado.clear();
  }
}

// Semáforo simple: a lo más `max` tareas a la vez; las demás esperan en orden de llegada
class Semaforo {
  private libres: number;
  private readonly cola: (() => void)[] = [];
  constructor(max: number) { this.libres = max; }
  async con<T>(tarea: () => Promise<T>): Promise<T> {
    if (this.libres > 0) this.libres -= 1;
    else await new Promise<void>((seguir) => this.cola.push(seguir));
    try {
      return await tarea();
    } finally {
      // El turno pasa directo al siguiente en la cola; si no hay nadie, queda libre
      const siguiente = this.cola.shift();
      if (siguiente) siguiente(); else this.libres += 1;
    }
  }
}

interface Sesion { id: number; nombre: string }
type Req = Request & { usuario?: Sesion; cuenta?: Usuario };

class ErrorHttp extends Error {
  constructor(readonly status: number, mensaje: string, readonly detalles?: unknown) { super(mensaje); }
}

// Esquemas de validación -----------------------------------------------------------------
const esquemaId = z.string().regex(/^[1-9]\d{0,8}$/, 'Identificador inválido').transform(Number);
const esquemaLogin = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email('Correo inválido')),
  password: z.string().min(1, 'Escribe tu contraseña').max(72, 'Contraseña demasiado larga'),
}).strict();
// Caracteres de control (NUL, escape, etc.). PostgreSQL no admite NUL en un texto: sin este filtro
// un comentario con NUL terminaba en un error 500
const CONTROL = /\p{Cc}/u;
// Control salvo salto de línea y tabulación (lo único que se acepta en un comentario)
const CONTROL_SALVO_LINEA_Y_TAB = /[^\P{Cc}\n\t]/u;
// Caracteres que no se ven: los rellenos Hangul (para Unicode son "letras" y pasaban la regex del
// nombre) y todo Default_Ignorable_Code_Point (espacio de ancho cero, selectores de variante, etc.)
const INVISIBLE = /[\p{Default_Ignorable_Code_Point}ᅟᅠㅤﾠ]/u;

// Registro: nombre visible con letras (incluye tildes y ñ), espacios, apóstrofo y guion, y al menos
// 2 letras que se vean; contraseña de 10 caracteres a 72 bytes (bcrypt ignora lo que pasa de 72 bytes)
const esquemaRegistro = z.object({
  nombre: z.string('Escribe tu nombre').trim()
    .min(2, 'El nombre debe tener al menos 2 caracteres')
    .max(60, 'El nombre puede tener hasta 60 caracteres')
    .refine((v) => !CONTROL.test(v), 'El nombre no puede tener caracteres de control')
    .refine((v) => !INVISIBLE.test(v), 'El nombre no puede tener caracteres invisibles')
    .regex(/^\p{L}[\p{L}\p{M} '’-]*$/u, 'El nombre solo puede tener letras, espacios, apóstrofos y guiones')
    .refine((v) => (v.match(/\p{L}/gu)?.length ?? 0) >= 2, 'El nombre debe tener al menos 2 letras'),
  email: z.string('Escribe tu correo').trim().toLowerCase().max(254).pipe(z.email('Correo inválido')),
  password: z.string('Escribe una contraseña')
    .min(10, 'La contraseña debe tener al menos 10 caracteres')
    .refine((v) => Buffer.byteLength(v, 'utf8') <= 72, 'La contraseña es demasiado larga (máximo 72 bytes)')
    .refine((v) => v.trim().length > 0, 'La contraseña no puede ser solo espacios'),
}).strict().refine((d) => {
  const usuario = typeof d?.email === 'string' ? (d.email.split('@')[0] ?? '') : '';
  return usuario.length < 4 || typeof d?.password !== 'string' || !d.password.toLowerCase().includes(usuario);
}, { message: 'La contraseña no puede contener tu correo', path: ['password'] });
// Comentario: admite saltos de línea (los \r\n de Windows se guardan como \n) y tabulaciones, pero
// ningún otro carácter de control
const esquemaComentario = z.object({
  texto: z.string('Escribe un comentario')
    .overwrite((t) => t.replace(/\r\n?/g, '\n'))
    .trim()
    .min(1, 'Escribe un comentario')
    .max(5000, 'Máximo 500 caracteres')
    .refine((t) => !CONTROL_SALVO_LINEA_Y_TAB.test(t), 'El comentario tiene caracteres de control no permitidos'),
}).strict();

// Pedido: el cliente solo dice cuántas unidades quiere (nunca el precio). Un campo extra, como
// "precio" o "total", se rechaza.
const esquemaCantidad = z.strictObject({
  cantidad: z.number('La cantidad debe ser un número entero')
    .int('La cantidad debe ser un número entero')
    .min(0, 'La cantidad no puede ser negativa')
    .max(20, 'Puedes pedir hasta 20 unidades de cada plato'),
}, { error: (i) => (i.code === 'unrecognized_keys' || i.code === 'invalid_type' ? 'Solo se puede indicar la cantidad' : undefined) });
// Vaciar y enviar no llevan datos: se acepta un cuerpo vacío o {}
const esquemaSinDatos = z.strictObject({}, {
  error: (i) => (i.code === 'unrecognized_keys' || i.code === 'invalid_type' ? 'Esta acción no recibe datos' : undefined),
}).optional();

function validar<T>(esquema: z.ZodType<T>, datos: unknown): T {
  const r = esquema.safeParse(datos);
  if (!r.success) {
    const detalles = r.error.issues.map((i) => ({ campo: i.path.join('.') || null, mensaje: i.message }));
    throw new ErrorHttp(400, detalles[0]?.mensaje ?? 'Datos inválidos', detalles);
  }
  return r.data;
}

const publico = (c: Comentario, usuario?: Sesion) => ({
  id: c.id, autor: c.autor, texto: c.texto, creado: c.creado.toISOString(), propio: usuario?.id === c.usuarioId,
});

// Pedidos: subtotales y total se calculan aquí con el precio que trae la base
const lineasPedido = (p: Pedido | null) =>
  (p?.items ?? []).map((l) => ({ itemId: l.itemId, nombre: l.nombre, precio: l.precio, cantidad: l.cantidad, subtotal: l.precio * l.cantidad }));
const sumar = (lineas: { subtotal: number }[]) => lineas.reduce((t, l) => t + l.subtotal, 0);

const pedidoAbierto = (p: Pedido | null, restauranteId: number) => {
  const items = lineasPedido(p);
  return { id: p?.id ?? null, restauranteId, estado: 'abierto' as const, items, total: sumar(items) };
};
const pedidoEnviado = (p: Pedido) => {
  const items = lineasPedido(p);
  return { id: p.id, restauranteId: p.restauranteId, estado: 'enviado' as const, enviado: p.enviado!.toISOString(), items, total: sumar(items) };
};
const pedidoHistorial = (p: Pedido) => {
  const items = lineasPedido(p);
  return {
    id: p.id, restauranteId: p.restauranteId, restaurante: p.restaurante, estado: p.estado,
    creado: p.creado.toISOString(), enviado: p.enviado?.toISOString() ?? null, total: sumar(items), items,
  };
};

export function crearApp(repo: Repo, op: Opciones) {
  const ahora = op.ahora ?? (() => new Date());
  const app = express();
  app.disable('x-powered-by');
  if (op.trustProxy) app.set('trust proxy', op.trustProxy);

  app.use(helmet({
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: 'same-origin' },
  }));
  app.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });

  // Registro de cada petición (método, ruta, estado, duración e IP); nunca cuerpos ni cookies
  app.use((req, res, next) => {
    const t = process.hrtime.bigint();
    res.on('finish', () => {
      if (process.env.NODE_ENV === 'test') return;
      const ms = Number(process.hrtime.bigint() - t) / 1e6;
      console.log(`${new Date().toISOString()} ${req.ip} ${req.method} ${req.originalUrl.split('?')[0]} ${res.statusCode} ${ms.toFixed(1)}ms`);
    });
    next();
  });

  // Los cambios exigen Content-Type JSON: un formulario de otro sitio no puede enviarlo sin CORS
  app.use((req, _res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !(req.headers['content-type'] ?? '').startsWith('application/json')) {
      return next(new ErrorHttp(415, 'La API solo acepta JSON'));
    }
    next();
  });
  app.use(express.json({ limit: '10kb' }));
  app.use(cookieParser());

  // Sesión: lee la cookie firmada si existe (no obliga)
  app.use((req: Req, _res, next) => {
    const token = req.cookies?.[COOKIE];
    if (token) {
      try {
        const p = jwt.verify(token, op.jwtSecret, { algorithms: ['HS256'] }) as jwt.JwtPayload;
        req.usuario = { id: Number(p.sub), nombre: String(p.nombre) };
      } catch { /* cookie vencida o alterada: se trata como sin sesión */ }
    }
    next();
  });

  const opcionesCookie = { httpOnly: true, secure: op.cookieSecure, sameSite: 'strict' as const, path: '/' };

  // La cookie firmada no basta: en cada ruta protegida se comprueba en la base que la cuenta siga
  // existiendo y activa. Si se desactivó (o se borró), la sesión deja de valer en ese momento y no
  // recién cuando vence la cookie.
  const requiereSesion = async (req: Req, res: Response, next: NextFunction) => {
    if (!req.usuario) return next(new ErrorHttp(401, 'Debes iniciar sesión'));
    const u = await repo.obtenerUsuario(req.usuario.id);
    if (!u) {
      res.clearCookie(COOKIE, opcionesCookie);
      return next(new ErrorHttp(401, 'Debes iniciar sesión'));
    }
    req.cuenta = u;
    req.usuario = { id: u.id, nombre: u.nombre };
    next();
  };

  const limiteRegistro = new LimitePorClave(op.maxRegistrosPorVentana ?? MAX_REGISTROS_POR_IP, MINUTOS_VENTANA_REGISTRO * 60_000);
  const limiteLogin = new LimitePorClave(op.maxLoginsPorVentana ?? MAX_LOGINS_POR_IP, MINUTOS_VENTANA_LOGIN * 60_000);
  const fallosPorCorreo = new FallosPorCorreo(MAX_INTENTOS, MINUTOS_BLOQUEO * 60_000);
  const turnosBcrypt = new Semaforo(MAX_BCRYPT_SIMULTANEOS);
  const comparar = (clave: string, hash: string) => turnosBcrypt.con(() => bcrypt.compare(clave, hash));

  const r = express.Router();

  r.get('/health', async (_req, res) => {
    await repo.comprobar();
    res.json({ estado: 'ok', version: op.version ?? 'desarrollo' });
  });

  // Autenticación ---------------------------------------------------------------------------
  // Login. Tres límites: por IP (frena el sondeo masivo y la carga de bcrypt), por correo exista o
  // no la cuenta (en memoria) y por cuenta en la base (persiste aunque la API se reinicie). Un correo
  // bloqueado y una cuenta bloqueada responden lo mismo y tardan lo mismo (se compara igual contra
  // el hash de relleno), así que ni el código ni el tiempo revelan si la cuenta existe.
  r.post('/auth/login', async (req, res) => {
    const { email, password } = validar(esquemaLogin, req.body);
    if (!limiteLogin.permitir(req.ip ?? 'desconocida', ahora().getTime())) {
      throw new ErrorHttp(429, `Demasiados intentos de inicio de sesión desde tu conexión. Intenta de nuevo en ${MINUTOS_VENTANA_LOGIN} minutos.`);
    }
    const u = await repo.buscarUsuarioPorEmail(email);
    const reservado = fallosPorCorreo.reservar(email, ahora().getTime());
    if (!reservado || (u?.bloqueadoHasta && u.bloqueadoHasta > ahora())) {
      if (reservado) fallosPorCorreo.terminar(email, null, ahora().getTime());
      await comparar(password, HASH_RELLENO);
      throw new ErrorHttp(429, MENSAJE_BLOQUEO);
    }
    let resultado: ResultadoLogin = null;
    try {
      const ok = await comparar(password, u?.passwordHash ?? HASH_RELLENO);
      if (!u || !u.activo || !ok) {
        resultado = 'fallo';
        if (u) {
          // La base suma el intento y decide el bloqueo con el valor que tiene guardado (atómico)
          const bloqueada = await repo.registrarIntentoFallido(u.id, MAX_INTENTOS, new Date(ahora().getTime() + MINUTOS_BLOQUEO * 60_000));
          if (bloqueada && process.env.NODE_ENV !== 'test') console.warn(`[login] cuenta ${u.id} bloqueada por ${MAX_INTENTOS} intentos fallidos`);
        }
        throw new ErrorHttp(401, 'Correo o contraseña incorrectos');
      }
      // Si otro intento simultáneo bloqueó la cuenta mientras se comparaba, no se entra
      if (!(await repo.limpiarIntentos(u.id, ahora()))) throw new ErrorHttp(429, MENSAJE_BLOQUEO);
      resultado = 'exito';
    } finally {
      fallosPorCorreo.terminar(email, resultado, ahora().getTime());
    }
    const token = jwt.sign({ nombre: u.nombre }, op.jwtSecret, { algorithm: 'HS256', subject: String(u.id), expiresIn: DURACION_SESION_S });
    res.cookie(COOKIE, token, { ...opcionesCookie, maxAge: DURACION_SESION_S * 1000 });
    res.json({ id: u.id, nombre: u.nombre, email: u.email });
  });

  // Registro: crea la cuenta (hash bcrypt) y deja la sesión iniciada. Límite por IP para
  // frenar la creación masiva de cuentas.
  r.post('/auth/registro', async (req, res) => {
    // Primero se valida (un error de tipeo no consume intentos); el límite cuenta los intentos que
    // llegan a la base, también los de correo repetido (frena el sondeo de qué correos existen)
    const { nombre, email, password } = validar(esquemaRegistro, req.body);
    if (!limiteRegistro.permitir(req.ip ?? 'desconocida', ahora().getTime())) {
      throw new ErrorHttp(429, `Demasiados intentos de registro desde tu conexión. Intenta de nuevo en ${MINUTOS_VENTANA_REGISTRO} minutos.`);
    }
    const hash = await turnosBcrypt.con(() => bcrypt.hash(password, 12));
    const u = await repo.crearUsuario(nombre, email, hash);
    if (!u) throw new ErrorHttp(409, 'Ya existe una cuenta con ese correo. Inicia sesión.');
    const token = jwt.sign({ nombre: u.nombre }, op.jwtSecret, { algorithm: 'HS256', subject: String(u.id), expiresIn: DURACION_SESION_S });
    res.cookie(COOKIE, token, { ...opcionesCookie, maxAge: DURACION_SESION_S * 1000 });
    res.status(201).json({ id: u.id, nombre: u.nombre, email: u.email });
  });

  r.post('/auth/logout', (_req, res) => {
    res.clearCookie(COOKIE, opcionesCookie);
    res.status(204).end();
  });

  // Datos de la cuenta leídos de la base por requiereSesion (el correo no va en la cookie)
  r.get('/auth/yo', requiereSesion, (req: Req, res) => {
    const u = req.cuenta!;
    res.json({ id: u.id, nombre: u.nombre, email: u.email });
  });

  // Carta -------------------------------------------------------------------------------------
  r.get('/restaurantes', async (_req, res) => {
    res.json(await repo.listarRestaurantes());
  });

  r.get('/restaurantes/:id', async (req, res) => {
    const id = validar(esquemaId, req.params.id);
    const rest = await repo.obtenerRestaurante(id);
    if (!rest) throw new ErrorHttp(404, 'Restaurante no encontrado');
    res.json(rest);
  });

  // Comentarios ------------------------------------------------------------------------------
  r.get('/restaurantes/:id/comentarios', async (req: Req, res) => {
    const id = validar(esquemaId, req.params.id);
    if (!(await repo.existeRestaurante(id))) throw new ErrorHttp(404, 'Restaurante no encontrado');
    res.json((await repo.listarComentarios(id)).map((c) => publico(c, req.usuario)));
  });

  r.post('/restaurantes/:id/comentarios', requiereSesion, async (req: Req, res) => {
    const id = validar(esquemaId, req.params.id);
    const { texto } = validar(esquemaComentario, req.body);
    if (!(await repo.existeRestaurante(id))) throw new ErrorHttp(404, 'Restaurante no encontrado');
    const c = await repo.crearComentario(id, req.usuario!.id, texto);
    res.status(201).json(publico(c, req.usuario));
  });

  // El dueño se comprueba dos veces: aquí (para responder 403) y en el WHERE del SQL
  const comentarioPropio = async (req: Req) => {
    const id = validar(esquemaId, req.params.id);
    const c = await repo.obtenerComentario(id);
    if (!c) throw new ErrorHttp(404, 'Comentario no encontrado');
    if (c.usuarioId !== req.usuario!.id) throw new ErrorHttp(403, 'No puedes modificar comentarios de otra persona');
    return id;
  };

  r.put('/comentarios/:id', requiereSesion, async (req: Req, res) => {
    const id = await comentarioPropio(req);
    const { texto } = validar(esquemaComentario, req.body);
    const c = await repo.actualizarComentario(id, req.usuario!.id, texto);
    if (!c) throw new ErrorHttp(403, 'No puedes modificar comentarios de otra persona');
    res.json(publico(c, req.usuario));
  });

  r.delete('/comentarios/:id', requiereSesion, async (req: Req, res) => {
    const id = await comentarioPropio(req);
    if (!(await repo.eliminarComentario(id, req.usuario!.id))) throw new ErrorHttp(403, 'No puedes modificar comentarios de otra persona');
    res.status(204).end();
  });

  r.get('/yo/comentarios', requiereSesion, async (req: Req, res) => {
    const lista = await repo.listarComentariosDeUsuario(req.usuario!.id);
    res.json(lista.map((c) => ({ id: c.id, restauranteId: c.restauranteId, restaurante: c.restaurante, texto: c.texto, creado: c.creado.toISOString() })));
  });

  // Pedidos ----------------------------------------------------------------------------------
  // Ninguna ruta recibe un id de pedido: siempre se usa el pedido del usuario de la sesión en el
  // restaurante de la URL, así que no hay forma de leer ni tocar el de otra persona.
  const restauranteDelPedido = async (req: Req) => {
    const id = validar(esquemaId, req.params.id);
    if (!(await repo.existeRestaurante(id))) throw new ErrorHttp(404, 'Restaurante no encontrado');
    return id;
  };

  r.get('/restaurantes/:id/pedido', requiereSesion, async (req: Req, res) => {
    const id = await restauranteDelPedido(req);
    res.json(pedidoAbierto(await repo.obtenerPedidoAbierto(req.usuario!.id, id), id));
  });

  r.put('/restaurantes/:id/pedido/items/:itemId', requiereSesion, async (req: Req, res) => {
    const id = validar(esquemaId, req.params.id);
    const itemId = validar(esquemaId, req.params.itemId);
    const { cantidad } = validar(esquemaCantidad, req.body);
    if (!(await repo.existeRestaurante(id))) throw new ErrorHttp(404, 'Restaurante no encontrado');
    if (!(await repo.fijarCantidadPedido(req.usuario!.id, id, itemId, cantidad))) {
      throw new ErrorHttp(404, 'Ese plato no está disponible en este restaurante');
    }
    res.json(pedidoAbierto(await repo.obtenerPedidoAbierto(req.usuario!.id, id), id));
  });

  r.delete('/restaurantes/:id/pedido', requiereSesion, async (req: Req, res) => {
    validar(esquemaSinDatos, req.body);
    const id = await restauranteDelPedido(req);
    await repo.vaciarPedido(req.usuario!.id, id);
    res.status(204).end();
  });

  r.post('/restaurantes/:id/pedido/enviar', requiereSesion, async (req: Req, res) => {
    validar(esquemaSinDatos, req.body);
    const id = await restauranteDelPedido(req);
    const p = await repo.enviarPedido(req.usuario!.id, id);
    if (!p) throw new ErrorHttp(400, 'Tu pedido está vacío: agrega al menos un plato antes de enviarlo');
    res.json(pedidoEnviado(p));
  });

  r.get('/yo/pedidos', requiereSesion, async (req: Req, res) => {
    res.json((await repo.listarPedidosDeUsuario(req.usuario!.id)).map(pedidoHistorial));
  });

  app.use('/api', r);
  app.use('/api', (_req, _res, next) => next(new ErrorHttp(404, 'Ruta no encontrada')));

  // Errores: al cliente solo un mensaje genérico; el detalle queda en el registro del servidor
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ErrorHttp) {
      return res.status(err.status).json(err.detalles ? { error: err.message, detalles: err.detalles } : { error: err.message });
    }
    const e = err as { type?: string; status?: number; message?: string };
    if (e?.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON mal formado' });
    if (e?.type === 'entity.too.large') return res.status(413).json({ error: 'Petición demasiado grande' });
    // Otros rechazos de express.json (charset o Content-Encoding no soportados, cuerpo cortado...)
    // traen su propio estado 4xx: es un error del cliente, no del servidor
    if (typeof e?.status === 'number' && e.status >= 400 && e.status < 500) {
      return res.status(e.status).json({ error: 'Petición no válida' });
    }
    console.error('[error]', e?.message ?? err);
    res.status(500).json({ error: 'Error interno del servidor' });
  });

  return app;
}
