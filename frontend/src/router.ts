// Router propio y mínimo: history.pushState para cambiar de página sin recargar y popstate
// para los botones Atrás/Adelante. Así no se agrega otra dependencia (menos cadena de suministro).
import { useEffect, useSyncExternalStore } from 'react';
import { esRutaInterna } from './rutas';

const oyentes = new Set<() => void>();

function avisar() {
  for (const oyente of oyentes) oyente();
}

function suscribir(oyente: () => void) {
  oyentes.add(oyente);
  window.addEventListener('popstate', oyente);
  return () => {
    oyentes.delete(oyente);
    window.removeEventListener('popstate', oyente);
  };
}

// Un string es estable entre renders mientras la dirección no cambie
function ubicacionActual(): string {
  return window.location.pathname + window.location.search;
}

/** Devuelve la ruta actual (pathname + search) y vuelve a renderizar cuando cambia. */
export function useUbicacion(): { pathname: string; search: string } {
  const ubicacion = useSyncExternalStore(suscribir, ubicacionActual);
  const corte = ubicacion.indexOf('?');
  return corte === -1
    ? { pathname: ubicacion, search: '' }
    : { pathname: ubicacion.slice(0, corte), search: ubicacion.slice(corte) };
}

// Desplazamiento ---------------------------------------------------------------------------
// Con pushState el navegador no sabe recuperar dónde estaba cada página (el contenido llega
// después, desde la API), así que se hace a mano: cada entrada del historial guarda su
// window.scrollY en el estado y, al volver con Atrás/Adelante, se recupera.

interface EstadoEntrada {
  desplazamiento?: number;
}

function desplazamientoGuardado(estado: unknown): number {
  const valor = (estado as EstadoEntrada | null)?.desplazamiento;
  return typeof valor === 'number' && Number.isFinite(valor) && valor > 0 ? valor : 0;
}

/** Anota en la entrada actual del historial dónde está la página, sin cambiar la dirección. */
function guardarDesplazamiento() {
  const estado = (window.history.state ?? {}) as EstadoEntrada;
  window.history.replaceState({ ...estado, desplazamiento: window.scrollY }, '');
}

let cancelarRestauracion: (() => void) | null = null;

// Si la persona mueve la página mientras se recupera la posición, se le deja hacerlo
const EVENTOS_DE_USUARIO = ['wheel', 'touchstart', 'keydown', 'mousedown'] as const;
// La página vuelve a pedir sus datos a la API: se reintenta mientras aún no alcanza el alto
const ESPERA_MAXIMA_MS = 2000;

function restaurarDesplazamiento(destino: number) {
  cancelarRestauracion?.();
  const limite = performance.now() + ESPERA_MAXIMA_MS;
  let cuadro = 0;

  const terminar = () => {
    cancelAnimationFrame(cuadro);
    for (const evento of EVENTOS_DE_USUARIO) window.removeEventListener(evento, terminar);
    cancelarRestauracion = null;
  };
  const intentar = () => {
    window.scrollTo(0, destino);
    if (Math.abs(window.scrollY - destino) > 1 && performance.now() < limite) cuadro = requestAnimationFrame(intentar);
    else terminar();
  };

  for (const evento of EVENTOS_DE_USUARIO) window.addEventListener(evento, terminar, { passive: true });
  cancelarRestauracion = terminar;
  // Se espera un cuadro para que React ya haya pintado la página a la que se volvió
  cuadro = requestAnimationFrame(intentar);
}

if (typeof window !== 'undefined') {
  if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';

  // La posición de la entrada actual se mantiene al día (al dejar de desplazarse), para que
  // Adelante también vuelva a donde estaba y al recargar la página no se pierda
  let pausa = 0;

  window.addEventListener('popstate', (e) => {
    // Un guardado pendiente de la página que se dejó ya no debe caer en la nueva entrada
    window.clearTimeout(pausa);
    restaurarDesplazamiento(desplazamientoGuardado(e.state));
  });

  window.addEventListener(
    'scroll',
    () => {
      window.clearTimeout(pausa);
      pausa = window.setTimeout(guardarDesplazamiento, 150);
    },
    { passive: true },
  );
  window.addEventListener('pagehide', guardarDesplazamiento);

  // Al recargar, la entrada conserva su estado: se vuelve a la misma altura
  const alCargar = desplazamientoGuardado(window.history.state);
  if (alCargar > 0) restaurarDesplazamiento(alCargar);
}

export function navegar(destino: string, { reemplazar = false } = {}) {
  if (!esRutaInterna(destino)) return;
  if (reemplazar) {
    window.history.replaceState(window.history.state, '', destino);
  } else if (destino !== ubicacionActual()) {
    cancelarRestauracion?.();
    // Antes de salir se anota dónde estaba esta página, para que Atrás vuelva ahí
    guardarDesplazamiento();
    window.history.pushState({ desplazamiento: 0 } satisfies EstadoEntrada, '', destino);
    // Página nueva: parte desde arriba
    window.scrollTo(0, 0);
  }
  avisar();
}

/** Pone el título de la pestaña según la página. */
export function useTitulo(titulo: string | null) {
  useEffect(() => {
    document.title = titulo ? `${titulo} · PNKSecurity` : 'PNKSecurity · Carta digital';
  }, [titulo]);
}
