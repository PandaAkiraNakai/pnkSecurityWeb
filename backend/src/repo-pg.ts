// Acceso a PostgreSQL. Todas las consultas van parametrizadas ($1, $2...): ningún dato del
// usuario se concatena al SQL. La conexión usa la cuenta pnk_app (permisos mínimos).
import pg from 'pg';
import type {
  Carta, Comentario, ComentarioPropio, LineaPedido, Pedido, Repo, Restaurante, RestauranteResumen, Usuario, UsuarioLogin,
} from './repo.js';

const SQL_COMENTARIO = `
  SELECT c.id, c.restaurante_id, c.usuario_id, u.nombre AS autor, c.texto, c.creado
  FROM comentarios c JOIN usuarios u ON u.id = c.usuario_id`;

type FilaComentario = { id: number; restaurante_id: number; usuario_id: number; autor: string; texto: string; creado: Date };
const aComentario = (f: FilaComentario): Comentario => ({
  id: f.id, restauranteId: f.restaurante_id, usuarioId: f.usuario_id, autor: f.autor, texto: f.texto, creado: f.creado,
});

// Un plato se puede pedir solo si la carta lo muestra: plato, categoría y carta visibles y no
// eliminados, y la carta es del restaurante indicado. "i" es el alias de la tabla items.
// "restaurante" es siempre un fragmento fijo del código ('$2' o 'p.restaurante_id'), nunca un
// dato del usuario: los valores siguen yendo como parámetros.
const COND_ITEM_EN_CARTA = (restaurante: '$2' | 'p.restaurante_id') => `
  i.visible AND i.eliminado IS NULL
  AND EXISTS (SELECT 1 FROM categorias cg JOIN cartas ca ON ca.id = cg.carta_id
              WHERE cg.id = i.categoria_id AND cg.visible AND cg.eliminado IS NULL
                AND ca.visible AND ca.eliminado IS NULL AND ca.restaurante_id = ${restaurante})`;

const SQL_PEDIDO = `
  SELECT p.id, p.restaurante_id, r.nombre AS restaurante, p.estado, p.creado, p.enviado
  FROM pedidos p JOIN restaurantes r ON r.id = p.restaurante_id`;

type FilaPedido = { id: number; restaurante_id: number; restaurante: string; estado: 'abierto' | 'enviado'; creado: Date; enviado: Date | null };

export class RepoPg implements Repo {
  constructor(private readonly pool: pg.Pool) {}

  static desdeUrl(url: string): RepoPg {
    const pool = new pg.Pool({ connectionString: url, max: 10, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 5_000 });
    pool.on('error', (e) => console.error('[bd] error en una conexión inactiva:', e.message));
    return new RepoPg(pool);
  }

  async comprobar(): Promise<void> {
    await this.pool.query('SELECT 1');
  }

  async existeRestaurante(id: number): Promise<boolean> {
    const r = await this.pool.query('SELECT 1 FROM restaurantes WHERE id = $1 AND eliminado IS NULL', [id]);
    return (r.rowCount ?? 0) > 0;
  }

  async listarRestaurantes(): Promise<RestauranteResumen[]> {
    // Cuenta solo los platos que la carta muestra (visibles y no eliminados)
    const r = await this.pool.query(
      `SELECT r.id, r.nombre, r.foto, d.calle || ' ' || d.numero || ', ' || d.comuna AS direccion,
              count(i.id)::int AS platos
       FROM restaurantes r
       JOIN direcciones d ON d.id = r.direccion_id
       LEFT JOIN cartas ca ON ca.restaurante_id = r.id AND ca.visible AND ca.eliminado IS NULL
       LEFT JOIN categorias cg ON cg.carta_id = ca.id AND cg.visible AND cg.eliminado IS NULL
       LEFT JOIN items i ON i.categoria_id = cg.id AND i.visible AND i.eliminado IS NULL
       WHERE r.eliminado IS NULL
       GROUP BY r.id, d.id
       ORDER BY r.nombre`);
    return r.rows;
  }

  async obtenerRestaurante(id: number): Promise<Restaurante | null> {
    const r = await this.pool.query(
      `SELECT r.id, r.nombre, r.fono, r.email, r.foto,
              d.calle || ' ' || d.numero || ', ' || d.comuna AS direccion
       FROM restaurantes r JOIN direcciones d ON d.id = r.direccion_id
       WHERE r.id = $1 AND r.eliminado IS NULL`, [id]);
    const fila = r.rows[0];
    if (!fila) return null;

    const filas = await this.pool.query(
      `SELECT ca.id AS carta_id, ca.nombre AS carta, ca.foto AS carta_foto,
              cg.id AS categoria_id, cg.nombre AS categoria,
              i.id, i.nombre, i.descripcion, i.tiempo, i.observaciones, i.precio, i.foto, i.destacado, i.puntuacion
       FROM cartas ca
       JOIN categorias cg ON cg.carta_id = ca.id AND cg.visible AND cg.eliminado IS NULL
       JOIN items i ON i.categoria_id = cg.id AND i.visible AND i.eliminado IS NULL
       WHERE ca.restaurante_id = $1 AND ca.visible AND ca.eliminado IS NULL
       ORDER BY ca.orden NULLS LAST, ca.id, cg.orden NULLS LAST, cg.id, i.orden NULLS LAST, i.id`, [id]);

    const cartas: Carta[] = [];
    for (const f of filas.rows) {
      let carta = cartas.find((c) => c.id === f.carta_id);
      if (!carta) { carta = { id: f.carta_id, nombre: f.carta, foto: f.carta_foto, categorias: [] }; cartas.push(carta); }
      let cat = carta.categorias.find((c) => c.id === f.categoria_id);
      if (!cat) { cat = { id: f.categoria_id, nombre: f.categoria, items: [] }; carta.categorias.push(cat); }
      cat.items.push({
        id: f.id, nombre: f.nombre, descripcion: f.descripcion, tiempo: f.tiempo, observaciones: f.observaciones,
        precio: f.precio, foto: f.foto, destacado: f.destacado, puntuacion: f.puntuacion,
      });
    }
    return { id: fila.id, nombre: fila.nombre, fono: fila.fono, email: fila.email, foto: fila.foto, direccion: fila.direccion, cartas };
  }

  async buscarUsuarioPorEmail(email: string): Promise<UsuarioLogin | null> {
    const r = await this.pool.query(
      `SELECT id, nombre, email, password_hash, activo, intentos_fallidos, bloqueado_hasta
       FROM usuarios WHERE email = $1`, [email]);
    const f = r.rows[0];
    if (!f) return null;
    return {
      id: f.id, nombre: f.nombre, email: f.email, passwordHash: f.password_hash, activo: f.activo,
      intentosFallidos: f.intentos_fallidos, bloqueadoHasta: f.bloqueado_hasta,
    };
  }

  async registrarIntentoFallido(usuarioId: number, max: number, bloqueoHasta: Date): Promise<boolean> {
    // Un solo UPDATE que suma sobre el valor guardado: la fila queda bloqueada mientras se escribe,
    // así que dos fallos simultáneos suman dos (antes se leía, se esperaba a bcrypt y se escribía un
    // número fijo, y los fallos en paralelo se pisaban). Ambas expresiones del SET usan el valor
    // anterior de intentos_fallidos. Al llegar al máximo bloquea y reinicia el contador; si no,
    // deja bloqueado_hasta como está (un fallo atrasado nunca borra un bloqueo).
    const r = await this.pool.query(
      `UPDATE usuarios SET
         intentos_fallidos = CASE WHEN intentos_fallidos + 1 >= $2 THEN 0 ELSE intentos_fallidos + 1 END,
         bloqueado_hasta   = CASE WHEN intentos_fallidos + 1 >= $2 THEN $3 ELSE bloqueado_hasta END
       WHERE id = $1
       RETURNING intentos_fallidos = 0 AS bloqueada`, [usuarioId, max, bloqueoHasta]);
    return r.rows[0]?.bloqueada === true;
  }

  async limpiarIntentos(usuarioId: number, ahora: Date): Promise<boolean> {
    // Solo si no está bloqueada en este momento: si otro intento simultáneo la bloqueó mientras se
    // comparaba la contraseña, el login no la desbloquea
    const r = await this.pool.query(
      `UPDATE usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL
       WHERE id = $1 AND (bloqueado_hasta IS NULL OR bloqueado_hasta <= $2)`, [usuarioId, ahora]);
    return (r.rowCount ?? 0) > 0;
  }

  async crearUsuario(nombre: string, email: string, passwordHash: string) {
    // ON CONFLICT: dos registros simultáneos con el mismo correo no fallan con error 500
    const r = await this.pool.query(
      `INSERT INTO usuarios (nombre, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING RETURNING id, nombre, email`, [nombre, email, passwordHash]);
    return r.rows[0] ?? null;
  }

  async obtenerUsuario(id: number): Promise<Usuario | null> {
    const r = await this.pool.query('SELECT id, nombre, email FROM usuarios WHERE id = $1 AND activo', [id]);
    return r.rows[0] ?? null;
  }

  async listarComentarios(restauranteId: number): Promise<Comentario[]> {
    const r = await this.pool.query(`${SQL_COMENTARIO} WHERE c.restaurante_id = $1 ORDER BY c.creado DESC, c.id DESC LIMIT 100`, [restauranteId]);
    return r.rows.map(aComentario);
  }

  async obtenerComentario(id: number): Promise<Comentario | null> {
    const r = await this.pool.query(`${SQL_COMENTARIO} WHERE c.id = $1`, [id]);
    return r.rows[0] ? aComentario(r.rows[0]) : null;
  }

  async crearComentario(restauranteId: number, usuarioId: number, texto: string): Promise<Comentario> {
    const r = await this.pool.query(
      'INSERT INTO comentarios (restaurante_id, usuario_id, texto) VALUES ($1, $2, $3) RETURNING id', [restauranteId, usuarioId, texto]);
    return (await this.obtenerComentario(r.rows[0].id))!;
  }

  async actualizarComentario(id: number, usuarioId: number, texto: string): Promise<Comentario | null> {
    const r = await this.pool.query(
      'UPDATE comentarios SET texto = $3, actualizado = now() WHERE id = $1 AND usuario_id = $2', [id, usuarioId, texto]);
    return (r.rowCount ?? 0) > 0 ? this.obtenerComentario(id) : null;
  }

  async eliminarComentario(id: number, usuarioId: number): Promise<boolean> {
    const r = await this.pool.query('DELETE FROM comentarios WHERE id = $1 AND usuario_id = $2', [id, usuarioId]);
    return (r.rowCount ?? 0) > 0;
  }

  async listarComentariosDeUsuario(usuarioId: number): Promise<ComentarioPropio[]> {
    const r = await this.pool.query(
      `SELECT c.id, c.restaurante_id, r.nombre AS restaurante, c.texto, c.creado
       FROM comentarios c JOIN restaurantes r ON r.id = c.restaurante_id
       WHERE c.usuario_id = $1 AND r.eliminado IS NULL
       ORDER BY c.creado DESC, c.id DESC LIMIT 100`, [usuarioId]);
    return r.rows.map((f) => ({ id: f.id, restauranteId: f.restaurante_id, restaurante: f.restaurante, texto: f.texto, creado: f.creado }));
  }

  // Pedidos ------------------------------------------------------------------------------------

  /** Ejecuta varias sentencias como una sola transacción (todo o nada). */
  private async enTransaccion<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      const resultado = await fn(c);
      await c.query('COMMIT');
      return resultado;
    } catch (e) {
      await c.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      c.release();
    }
  }

  /**
   * Id del pedido abierto del usuario en el restaurante, bloqueado (FOR UPDATE) hasta el fin de la
   * transacción para que agregar, vaciar y enviar el mismo pedido no se crucen. Con crear=true lo
   * crea si no existe: el índice único parcial evita que dos peticiones simultáneas creen dos.
   */
  private async pedidoAbiertoBloqueado(c: pg.PoolClient, usuarioId: number, restauranteId: number, crear: boolean): Promise<number | null> {
    // Primero se busca (así no se gasta un id de la secuencia en cada cambio) y solo si no hay se
    // inserta; se reintenta si otra petición lo creó o lo envió entre medio
    for (let intento = 0; intento < 4; intento++) {
      const r = await c.query(
        `SELECT id FROM pedidos WHERE usuario_id = $1 AND restaurante_id = $2 AND estado = 'abierto' FOR UPDATE`,
        [usuarioId, restauranteId]);
      if (r.rows[0]) return r.rows[0].id as number;
      if (!crear) return null;
      await c.query(
        `INSERT INTO pedidos (usuario_id, restaurante_id) VALUES ($1, $2)
         ON CONFLICT (usuario_id, restaurante_id) WHERE estado = 'abierto' DO NOTHING`, [usuarioId, restauranteId]);
    }
    throw new Error('No se pudo obtener el pedido abierto');
  }

  /**
   * Platos de varios pedidos. En un pedido abierto el nombre y el precio salen de items (y solo
   * cuentan los platos que la carta muestra hoy); un pedido enviado conserva los platos que se
   * enviaron con el nombre y el precio congelados en pedido_items al enviarlo.
   */
  private async lineas(c: pg.Pool | pg.PoolClient, pedidoIds: number[]): Promise<Map<number, LineaPedido[]>> {
    const mapa = new Map<number, LineaPedido[]>(pedidoIds.map((id) => [id, []]));
    if (pedidoIds.length === 0) return mapa;
    const r = await c.query(
      `SELECT pi.pedido_id, pi.item_id, COALESCE(pi.nombre, i.nombre) AS nombre, COALESCE(pi.precio, i.precio) AS precio, pi.cantidad
       FROM pedido_items pi
       JOIN pedidos p ON p.id = pi.pedido_id
       JOIN items i ON i.id = pi.item_id
       WHERE pi.pedido_id = ANY($1::int[])
         AND (p.estado = 'enviado' OR (${COND_ITEM_EN_CARTA('p.restaurante_id')}))
       ORDER BY COALESCE(pi.nombre, i.nombre), i.id`, [pedidoIds]);
    for (const f of r.rows) {
      mapa.get(f.pedido_id)?.push({ itemId: f.item_id, nombre: f.nombre, precio: f.precio, cantidad: f.cantidad });
    }
    return mapa;
  }

  private async pedidosConLineas(c: pg.Pool | pg.PoolClient, filas: FilaPedido[]): Promise<Pedido[]> {
    const lineas = await this.lineas(c, filas.map((f) => f.id));
    return filas.map((f) => ({
      id: f.id, restauranteId: f.restaurante_id, restaurante: f.restaurante, estado: f.estado,
      creado: f.creado, enviado: f.enviado, items: lineas.get(f.id) ?? [],
    }));
  }

  async obtenerPedidoAbierto(usuarioId: number, restauranteId: number): Promise<Pedido | null> {
    const r = await this.pool.query(
      `${SQL_PEDIDO} WHERE p.usuario_id = $1 AND p.restaurante_id = $2 AND p.estado = 'abierto'`, [usuarioId, restauranteId]);
    if (!r.rows[0]) return null;
    return (await this.pedidosConLineas(this.pool, r.rows))[0]!;
  }

  async fijarCantidadPedido(usuarioId: number, restauranteId: number, itemId: number, cantidad: number): Promise<boolean> {
    return this.enTransaccion(async (c) => {
      const plato = await c.query(`SELECT 1 FROM items i WHERE i.id = $1 AND ${COND_ITEM_EN_CARTA('$2')}`, [itemId, restauranteId]);
      if ((plato.rowCount ?? 0) === 0) return false;
      if (cantidad === 0) {
        // Quitar un plato no crea un pedido vacío
        const pedidoId = await this.pedidoAbiertoBloqueado(c, usuarioId, restauranteId, false);
        if (pedidoId !== null) await c.query('DELETE FROM pedido_items WHERE pedido_id = $1 AND item_id = $2', [pedidoId, itemId]);
        return true;
      }
      const pedidoId = await this.pedidoAbiertoBloqueado(c, usuarioId, restauranteId, true);
      await c.query(
        `INSERT INTO pedido_items (pedido_id, item_id, cantidad) VALUES ($1, $2, $3)
         ON CONFLICT (pedido_id, item_id) DO UPDATE SET cantidad = EXCLUDED.cantidad`, [pedidoId, itemId, cantidad]);
      return true;
    });
  }

  async vaciarPedido(usuarioId: number, restauranteId: number): Promise<void> {
    await this.enTransaccion(async (c) => {
      const pedidoId = await this.pedidoAbiertoBloqueado(c, usuarioId, restauranteId, false);
      if (pedidoId !== null) await c.query('DELETE FROM pedido_items WHERE pedido_id = $1', [pedidoId]);
    });
  }

  async enviarPedido(usuarioId: number, restauranteId: number): Promise<Pedido | null> {
    return this.enTransaccion(async (c) => {
      const pedidoId = await this.pedidoAbiertoBloqueado(c, usuarioId, restauranteId, false);
      if (pedidoId === null) return null;
      const disponibles = await c.query(
        `SELECT count(*)::int AS n FROM pedido_items pi JOIN items i ON i.id = pi.item_id
         WHERE pi.pedido_id = $1 AND ${COND_ITEM_EN_CARTA('$2')}`, [pedidoId, restauranteId]);
      if (disponibles.rows[0].n === 0) return null;
      // Se envía solo lo que la carta muestra hoy: los platos retirados de la carta salen del pedido
      await c.query(
        `DELETE FROM pedido_items pi WHERE pi.pedido_id = $1
         AND NOT EXISTS (SELECT 1 FROM items i WHERE i.id = pi.item_id AND ${COND_ITEM_EN_CARTA('$2')})`, [pedidoId, restauranteId]);
      // Se congelan precio y nombre (copiados de items en la misma sentencia, nunca desde la API)
      // antes de cambiar el estado: los triggers de la 005 solo dejan tocar los platos de un pedido
      // abierto, y el de la 006 rechaza enviar un pedido con platos sin congelar
      await c.query(
        `UPDATE pedido_items pi SET precio = i.precio, nombre = i.nombre
         FROM items i WHERE i.id = pi.item_id AND pi.pedido_id = $1`, [pedidoId]);
      await c.query(`UPDATE pedidos SET estado = 'enviado', enviado = now() WHERE id = $1`, [pedidoId]);
      const r = await c.query(`${SQL_PEDIDO} WHERE p.id = $1`, [pedidoId]);
      return (await this.pedidosConLineas(c, r.rows))[0]!;
    });
  }

  async listarPedidosDeUsuario(usuarioId: number): Promise<Pedido[]> {
    const r = await this.pool.query(
      `${SQL_PEDIDO} WHERE p.usuario_id = $1 AND (p.estado = 'enviado' OR r.eliminado IS NULL)
       ORDER BY p.creado DESC, p.id DESC LIMIT 100`, [usuarioId]);
    // Los pedidos abiertos sin platos (carritos vacíos) no se muestran en el historial
    return (await this.pedidosConLineas(this.pool, r.rows)).filter((p) => p.estado === 'enviado' || p.items.length > 0);
  }
}
