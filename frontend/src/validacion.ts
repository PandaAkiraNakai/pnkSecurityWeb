// Validaciones del lado del navegador: solo mejoran la experiencia del usuario.
// La API valida lo mismo en el servidor y es la que decide.

export const MAX_COMENTARIO = 500;

export function validarComentario(texto: string): string | null {
  const limpio = texto.trim();
  if (limpio.length === 0) return 'Escribe un comentario';
  if (limpio.length > MAX_COMENTARIO) return `Máximo ${MAX_COMENTARIO} caracteres`;
  return null;
}

export interface DatosRegistro {
  nombre: string;
  email: string;
  password: string;
  repetir: string;
}

export const MIN_PASSWORD = 10;
/** bcrypt solo usa los primeros 72 bytes: la API rechaza contraseñas más largas. */
export const MAX_PASSWORD_BYTES = 72;
/** Máximo de caracteres de la contraseña al iniciar sesión (el mismo que acepta la API). */
export const MAX_PASSWORD_LOGIN = 72;
/**
 * maxLength de los campos de contraseña, igual en el login y en el registro. Es holgado a
 * propósito: si fuera 72, el navegador cortaría en silencio una contraseña pegada más larga
 * y se guardaría otra distinta; así llega completa y la validación avisa que sobra.
 */
export const LARGO_CAMPO_PASSWORD = 256;
const NOMBRE_VALIDO = /^\p{L}[\p{L}\p{M} '’-]*$/u;
// La misma expresión que usa z.email() de zod 4 en la API (zod/v4/core/regexes.js, «email»),
// para no aceptar aquí un correo que el servidor después rechaza. Solo se quitó el «\» antes
// de los «-» que cierran cada [...]: ahí el guion ya es literal, así que acepta lo mismo.
const CORREO_VALIDO = /^(?:[A-Za-z0-9_'+-]+\.)*[A-Za-z0-9_'+-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/;

/** Correo con el mismo formato que exige la API (después de quitar espacios y pasar a minúsculas). */
export function correoValido(email: string): boolean {
  const limpio = email.trim().toLowerCase();
  return limpio.length <= 254 && CORREO_VALIDO.test(limpio);
}

// Devuelve el primer problema encontrado o null. Son las mismas reglas que aplica la API.
export function validarRegistro(d: DatosRegistro): string | null {
  const nombre = d.nombre.trim();
  const email = d.email.trim().toLowerCase();
  if (nombre.length < 2) return 'El nombre debe tener al menos 2 caracteres';
  if (nombre.length > 60) return 'El nombre puede tener hasta 60 caracteres';
  if (!NOMBRE_VALIDO.test(nombre)) return 'El nombre solo puede tener letras, espacios, apóstrofos y guiones';
  if (!correoValido(email)) return 'Correo inválido';
  if (d.password.length < MIN_PASSWORD) return `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres`;
  if (new TextEncoder().encode(d.password).length > MAX_PASSWORD_BYTES) {
    return `La contraseña es demasiado larga (máximo ${MAX_PASSWORD_BYTES} bytes)`;
  }
  if (!d.password.trim()) return 'La contraseña no puede ser solo espacios';
  const usuario = email.split('@')[0] ?? '';
  if (usuario.length >= 4 && d.password.toLowerCase().includes(usuario)) return 'La contraseña no puede contener tu correo';
  if (d.password !== d.repetir) return 'Las contraseñas no coinciden';
  return null;
}

// Inicio de sesión: solo lo mínimo para no mandar algo que la API rechaza de entrada
export function validarLogin(email: string, password: string): string | null {
  if (!email.trim() || !password) return 'Ingresa tu correo y tu contraseña';
  if (password.length > MAX_PASSWORD_LOGIN) return `La contraseña es demasiado larga (máximo ${MAX_PASSWORD_LOGIN} caracteres)`;
  return null;
}

const formatoCLP = new Intl.NumberFormat('es-CL', {
  style: 'currency',
  currency: 'CLP',
  maximumFractionDigits: 0,
});

export function formatearPrecio(n: number): string {
  return formatoCLP.format(n);
}

const formatoFecha = new Intl.DateTimeFormat('es-CL', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export function formatearFecha(iso: string): string {
  const fecha = new Date(iso);
  return Number.isNaN(fecha.getTime()) ? iso : formatoFecha.format(fecha);
}

/** Texto de la tarjeta de un restaurante según cuántos platos visibles tiene su carta. */
export function textoPlatos(n: number): string {
  if (n <= 0) return 'Carta en preparación';
  return n === 1 ? '1 plato' : `${n} platos`;
}
