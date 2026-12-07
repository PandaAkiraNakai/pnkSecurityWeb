// Contrato de acceso a datos. La API depende de esta interfaz, no de PostgreSQL:
// en producción se usa RepoPg (repo-pg.ts) y en las pruebas un repositorio en memoria.

export interface Item {
  id: number;
  nombre: string;
  descripcion: string | null;
  tiempo: string | null;
  observaciones: string | null;
  precio: number;
  foto: string | null;
  destacado: boolean;
  puntuacion: number;
}

export interface Categoria { id: number; nombre: string; items: Item[] }
export interface Carta { id: number; nombre: string; foto: string | null; categorias: Categoria[] }

export interface Restaurante {
  id: number;
  nombre: string;
  fono: string;
  email: string | null;
  foto: string | null;
  direccion: string;
  cartas: Carta[];
}

export interface RestauranteResumen {
  id: number;
  nombre: string;
  direccion: string;
  foto: string | null;
  platos: number;
}

export interface UsuarioLogin {
  id: number;
  nombre: string;
  email: string;
  passwordHash: string;
  activo: boolean;
  intentosFallidos: number;
  bloqueadoHasta: Date | null;
}

export interface Comentario {
  id: number;
  restauranteId: number;
  usuarioId: number;
  autor: string;
  texto: string;
  creado: Date;
}

/** Comentario visto por su autor en "Mi cuenta" (incluye el restaurante). */
export interface ComentarioPropio {
  id: number;
  restauranteId: number;
  restaurante: string;
  texto: string;
  creado: Date;
}

export interface Usuario { id: number; nombre: string; email: string }

/**
 * Plato dentro de un pedido. Nombre y precio vienen siempre de la base, nunca del cliente: en un
 * pedido abierto, los de la tabla items en este momento; en uno enviado, los que se congelaron al
 * enviarlo (cambiar la carta después no altera lo que ya se pidió).
 */
export interface LineaPedido {
  itemId: number;
  nombre: string;
  precio: number;
  cantidad: number;
}

export interface Pedido {
  id: number;
  restauranteId: number;
  restaurante: string;
  estado: 'abierto' | 'enviado';
  creado: Date;
  enviado: Date | null;
  items: LineaPedido[];
}

export interface Repo {
  listarRestaurantes(): Promise<RestauranteResumen[]>;
  obtenerRestaurante(id: number): Promise<Restaurante | null>;
  existeRestaurante(id: number): Promise<boolean>;
  buscarUsuarioPorEmail(email: string): Promise<UsuarioLogin | null>;
  /**
   * Suma un intento fallido en una sola operación atómica de la base (dos fallos simultáneos suman
   * dos). Al llegar a `max` bloquea la cuenta hasta `bloqueoHasta` y reinicia el contador. Nunca
   * quita un bloqueo. Devuelve true si este fallo fue el que bloqueó la cuenta.
   */
  registrarIntentoFallido(usuarioId: number, max: number, bloqueoHasta: Date): Promise<boolean>;
  /**
   * Login correcto: reinicia el contador, pero solo si la cuenta no quedó bloqueada mientras tanto
   * (por otro intento simultáneo). Devuelve false si está bloqueada en `ahora`.
   */
  limpiarIntentos(usuarioId: number, ahora: Date): Promise<boolean>;
  /** Crea la cuenta; devuelve null si el correo ya está registrado. */
  crearUsuario(nombre: string, email: string, passwordHash: string): Promise<Usuario | null>;
  /** Datos de una cuenta activa; null si no existe o está desactivada. */
  obtenerUsuario(id: number): Promise<Usuario | null>;
  listarComentarios(restauranteId: number): Promise<Comentario[]>;
  obtenerComentario(id: number): Promise<Comentario | null>;
  crearComentario(restauranteId: number, usuarioId: number, texto: string): Promise<Comentario>;
  /** Actualiza solo si el comentario pertenece al usuario; devuelve null si no. */
  actualizarComentario(id: number, usuarioId: number, texto: string): Promise<Comentario | null>;
  /** Borra solo si el comentario pertenece al usuario; devuelve false si no. */
  eliminarComentario(id: number, usuarioId: number): Promise<boolean>;
  /** Comentarios escritos por el usuario, más nuevos primero. */
  listarComentariosDeUsuario(usuarioId: number): Promise<ComentarioPropio[]>;

  // Pedidos: ningún método recibe un id de pedido; siempre se trabaja con el pedido del usuario
  // indicado (que la API toma de la sesión), así que no hay forma de tocar el de otra persona.
  /** Pedido abierto del usuario en el restaurante, solo con los platos que la carta muestra hoy. */
  obtenerPedidoAbierto(usuarioId: number, restauranteId: number): Promise<Pedido | null>;
  /**
   * Fija la cantidad de un plato en el pedido abierto (lo crea si no existe; 0 quita el plato).
   * Devuelve false si el plato no existe, no está visible o no es de ese restaurante.
   */
  fijarCantidadPedido(usuarioId: number, restauranteId: number, itemId: number, cantidad: number): Promise<boolean>;
  /** Quita todos los platos del pedido abierto. */
  vaciarPedido(usuarioId: number, restauranteId: number): Promise<void>;
  /**
   * Envía el pedido abierto y congela el precio y el nombre de cada plato en la misma transacción;
   * devuelve null si no hay pedido o no tiene platos disponibles.
   */
  enviarPedido(usuarioId: number, restauranteId: number): Promise<Pedido | null>;
  /** Pedidos del usuario (abiertos con platos y enviados), más nuevos primero. */
  listarPedidosDeUsuario(usuarioId: number): Promise<Pedido[]>;
  comprobar(): Promise<void>;
}
