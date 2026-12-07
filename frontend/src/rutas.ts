// Rutas de la aplicación. Es una función pura (sin window ni React) para poder probarla sola.

export type Pagina = 'inicio' | 'restaurante' | 'cuenta' | 'no-encontrado';

export interface Ruta {
  pagina: Pagina;
  /** Id del restaurante cuando pagina es 'restaurante'; null en las demás. */
  id: number | null;
  /** Dirección canónica a la que hay que cambiar la barra (con replaceState), o null. */
  redirigirA: string | null;
}

export const RUTA_INICIO = '/';
export const RUTA_CUENTA = '/cuenta';

export function rutaRestaurante(id: number): string {
  return `/restaurante/${id}`;
}

// Los ids son enteros positivos sin ceros a la izquierda, igual que los acepta la API
const ID_VALIDO = /^[1-9]\d{0,8}$/;

function idDesde(valor: string | null): number | null {
  return valor !== null && ID_VALIDO.test(valor) ? Number(valor) : null;
}

const NO_ENCONTRADO: Ruta = { pagina: 'no-encontrado', id: null, redirigirA: null };

export function resolverRuta(pathname: string, search: string): Ruta {
  // "/cuenta/" equivale a "/cuenta"; la raíz se queda como está
  const camino = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname;

  if (camino === '/' || camino === '/index.html' || camino === '/index.php') {
    // Compatibilidad con los QR antiguos de la versión PHP ("/index.php?id=N" o "/?id=N"):
    // pasan a "/restaurante/N"; sin id llevan al inicio
    const parametros = new URLSearchParams(search);
    if (parametros.has('id')) {
      const id = idDesde(parametros.get('id'));
      return id === null ? NO_ENCONTRADO : { pagina: 'restaurante', id, redirigirA: rutaRestaurante(id) };
    }
    return { pagina: 'inicio', id: null, redirigirA: camino === '/' ? null : RUTA_INICIO };
  }

  if (camino === RUTA_CUENTA) return { pagina: 'cuenta', id: null, redirigirA: null };

  const restaurante = /^\/restaurante\/([^/]+)$/.exec(camino);
  if (restaurante) {
    const id = idDesde(restaurante[1] ?? null);
    return id === null ? NO_ENCONTRADO : { pagina: 'restaurante', id, redirigirA: null };
  }

  return NO_ENCONTRADO;
}

// Solo se navega dentro del mismo sitio: "//otro.com" o "/\otro.com" el navegador los
// interpreta como otro dominio, así que no cuentan como rutas internas.
export function esRutaInterna(destino: string): boolean {
  return /^\/(?![/\\])/.test(destino);
}
