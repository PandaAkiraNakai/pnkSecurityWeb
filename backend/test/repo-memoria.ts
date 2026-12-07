// Repositorio en memoria para las pruebas: mismo contrato que RepoPg, sin base de datos.
import bcrypt from 'bcryptjs';
import type { Comentario, Item, LineaPedido, Pedido, Repo, Restaurante, UsuarioLogin } from '../src/repo.js';

export const CLAVE_PRUEBA = 'Clave-de-prueba-1';

// Pedido guardado: como en la base, qué plato y cuántas unidades; precio y nombre quedan vacíos
// mientras está abierto y se congelan al enviarlo
interface PedidoGuardado {
  id: number;
  usuarioId: number;
  restauranteId: number;
  estado: 'abierto' | 'enviado';
  creado: Date;
  enviado: Date | null;
  items: { itemId: number; cantidad: number; precio?: number; nombre?: string }[];
}

export async function crearRepoMemoria() {
  const hash = await bcrypt.hash(CLAVE_PRUEBA, 4);
  const usuarios: UsuarioLogin[] = [
    { id: 1, nombre: 'Alondra', email: 'alondra@pnk.test', passwordHash: hash, activo: true, intentosFallidos: 0, bloqueadoHasta: null },
    { id: 2, nombre: 'Bruno', email: 'bruno@pnk.test', passwordHash: hash, activo: true, intentosFallidos: 0, bloqueadoHasta: null },
    { id: 3, nombre: 'Inactiva', email: 'inactiva@pnk.test', passwordHash: hash, activo: false, intentosFallidos: 0, bloqueadoHasta: null },
  ];
  // Solo lo que la carta muestra (visible y no eliminado), igual que obtenerRestaurante en RepoPg
  const restaurantes: Restaurante[] = [
    {
      id: 1, nombre: 'Afríca Restobar', fono: '22334455', email: 'mail@correo.cl', foto: 'resto1.jpg', direccion: 'Avenida Argentina 951, La Serena',
      cartas: [{ id: 4, nombre: 'Principales', foto: null, categorias: [{ id: 3, nombre: 'Carnes', items: [
        { id: 5, nombre: 'Lomo a lo pobre', descripcion: 'Lomo con papas fritas', tiempo: '30 minutos', observaciones: null, precio: 12500, foto: 'item5.jpg', destacado: true, puntuacion: 5 },
      ] }] }],
    },
    {
      id: 2, nombre: 'Restaurant la Bahía', fono: '512323232', email: 'mail1@correo.cl', foto: 'la-bahia.jpg', direccion: 'Balmaceda 357, La Serena',
      cartas: [{ id: 11, nombre: 'Principal', foto: null, categorias: [{ id: 14, nombre: 'Carnes', items: [
        { id: 7, nombre: 'Lomo a lo pobre', descripcion: 'Lomo a lo pobre', tiempo: '20 minutos', observaciones: null, precio: 9900, foto: 'lomo-a-lo-pobre.jpg', destacado: true, puntuacion: 3 },
      ] }] }],
    },
  ];
  // Plato que existe en la base pero la carta no muestra (eliminado): no se puede pedir
  const ocultos: (Item & { restauranteId: number })[] = [
    { id: 3, restauranteId: 1, nombre: 'Porotos granados', descripcion: null, tiempo: null, observaciones: null, precio: 3500, foto: null, destacado: false, puntuacion: 5 },
  ];
  const comentarios: Comentario[] = [
    { id: 1, restauranteId: 1, usuarioId: 2, autor: 'Bruno', texto: 'Comentario de Bruno', creado: new Date('2026-11-20T12:00:00Z') },
  ];
  const pedidos: PedidoGuardado[] = [];
  let sig = 2;
  let sigPedido = 1;

  const platosDe = (r: Restaurante) => r.cartas.flatMap((c) => c.categorias.flatMap((cg) => cg.items));
  const restauranteDe = (id: number) => restaurantes.find((r) => r.id === id);
  const platoEnCarta = (restauranteId: number, itemId: number) => {
    const r = restauranteDe(restauranteId);
    return r ? platosDe(r).find((i) => i.id === itemId) : undefined;
  };
  // Para los pedidos enviados basta con que el plato exista (aunque hoy esté oculto)
  const platoCualquiera = (itemId: number) =>
    restaurantes.flatMap(platosDe).find((i) => i.id === itemId) ?? ocultos.find((i) => i.id === itemId);
  const abierto = (usuarioId: number, restauranteId: number) =>
    pedidos.find((p) => p.usuarioId === usuarioId && p.restauranteId === restauranteId && p.estado === 'abierto');

  // Arma el pedido como RepoPg: nombre y precio congelados si el pedido se envió (COALESCE) y, si
  // no, los de la carta en este momento
  const armar = (p: PedidoGuardado): Pedido => {
    const items: LineaPedido[] = [];
    for (const l of p.items) {
      const plato = p.estado === 'abierto' ? platoEnCarta(p.restauranteId, l.itemId) : platoCualquiera(l.itemId);
      if (plato) items.push({ itemId: l.itemId, nombre: l.nombre ?? plato.nombre, precio: l.precio ?? plato.precio, cantidad: l.cantidad });
    }
    items.sort((a, b) => a.nombre.localeCompare(b.nombre) || a.itemId - b.itemId);
    return {
      id: p.id, restauranteId: p.restauranteId, restaurante: restauranteDe(p.restauranteId)?.nombre ?? '',
      estado: p.estado, creado: p.creado, enviado: p.enviado, items,
    };
  };

  const repo: Repo = {
    async comprobar() {},
    async existeRestaurante(id) { return restauranteDe(id) !== undefined; },
    async listarRestaurantes() {
      return restaurantes.map((r) => ({ id: r.id, nombre: r.nombre, direccion: r.direccion, foto: r.foto, platos: platosDe(r).length }));
    },
    async obtenerRestaurante(id) { return restauranteDe(id) ?? null; },
    async buscarUsuarioPorEmail(email) { const u = usuarios.find((x) => x.email === email); return u ? { ...u } : null; },
    // Igual que el UPDATE atómico de RepoPg: suma sobre el valor guardado en el momento de escribir
    // (no sobre lo que se leyó antes de bcrypt) y nunca quita un bloqueo
    async registrarIntentoFallido(id, max, hasta) {
      const u = usuarios.find((x) => x.id === id)!;
      const intentos = u.intentosFallidos + 1;
      if (intentos >= max) { u.intentosFallidos = 0; u.bloqueadoHasta = hasta; return true; }
      u.intentosFallidos = intentos;
      return false;
    },
    async crearUsuario(nombre, email, passwordHash) {
      if (usuarios.some((u) => u.email === email)) return null;
      const u = { id: usuarios.length + 1, nombre, email, passwordHash, activo: true, intentosFallidos: 0, bloqueadoHasta: null };
      usuarios.push(u);
      return { id: u.id, nombre, email };
    },
    async obtenerUsuario(id) {
      const u = usuarios.find((x) => x.id === id && x.activo);
      return u ? { id: u.id, nombre: u.nombre, email: u.email } : null;
    },
    async limpiarIntentos(id, ahora) {
      const u = usuarios.find((x) => x.id === id)!;
      if (u.bloqueadoHasta && u.bloqueadoHasta > ahora) return false;
      u.intentosFallidos = 0; u.bloqueadoHasta = null;
      return true;
    },
    async listarComentarios(rid) { return comentarios.filter((c) => c.restauranteId === rid).sort((a, b) => b.creado.getTime() - a.creado.getTime()); },
    async obtenerComentario(id) { return comentarios.find((c) => c.id === id) ?? null; },
    async crearComentario(rid, uid, texto) {
      const c = { id: sig++, restauranteId: rid, usuarioId: uid, autor: usuarios.find((u) => u.id === uid)!.nombre, texto, creado: new Date() };
      comentarios.push(c); return c;
    },
    async actualizarComentario(id, uid, texto) { const c = comentarios.find((x) => x.id === id && x.usuarioId === uid); if (!c) return null; c.texto = texto; return c; },
    async eliminarComentario(id, uid) { const i = comentarios.findIndex((x) => x.id === id && x.usuarioId === uid); if (i < 0) return false; comentarios.splice(i, 1); return true; },
    async listarComentariosDeUsuario(uid) {
      return comentarios
        .filter((c) => c.usuarioId === uid)
        .sort((a, b) => b.creado.getTime() - a.creado.getTime() || b.id - a.id)
        .map((c) => ({ id: c.id, restauranteId: c.restauranteId, restaurante: restauranteDe(c.restauranteId)?.nombre ?? '', texto: c.texto, creado: c.creado }));
    },

    async obtenerPedidoAbierto(uid, rid) { const p = abierto(uid, rid); return p ? armar(p) : null; },
    async fijarCantidadPedido(uid, rid, itemId, cantidad) {
      if (!platoEnCarta(rid, itemId)) return false;
      let p = abierto(uid, rid);
      if (cantidad === 0) {
        if (p) p.items = p.items.filter((l) => l.itemId !== itemId);
        return true;
      }
      if (!p) {
        p = { id: sigPedido++, usuarioId: uid, restauranteId: rid, estado: 'abierto', creado: new Date(), enviado: null, items: [] };
        pedidos.push(p);
      }
      const linea = p.items.find((l) => l.itemId === itemId);
      if (linea) linea.cantidad = cantidad; else p.items.push({ itemId, cantidad });
      return true;
    },
    async vaciarPedido(uid, rid) { const p = abierto(uid, rid); if (p) p.items = []; },
    async enviarPedido(uid, rid) {
      const p = abierto(uid, rid);
      if (!p) return null;
      const disponibles = p.items.filter((l) => platoEnCarta(rid, l.itemId));
      if (disponibles.length === 0) return null;
      // Congela precio y nombre de cada plato, como enviarPedido en RepoPg
      p.items = disponibles.map((l) => {
        const plato = platoEnCarta(rid, l.itemId)!;
        return { ...l, precio: plato.precio, nombre: plato.nombre };
      });
      p.estado = 'enviado';
      p.enviado = new Date();
      return armar(p);
    },
    async listarPedidosDeUsuario(uid) {
      return pedidos
        .filter((p) => p.usuarioId === uid)
        .sort((a, b) => b.creado.getTime() - a.creado.getTime() || b.id - a.id)
        .map(armar)
        .filter((p) => p.estado === 'enviado' || p.items.length > 0);
    },
  };
  return { repo, usuarios, comentarios, restaurantes, pedidos };
}
