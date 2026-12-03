import { describe, expect, it } from 'vitest';
import { esRutaInterna, resolverRuta, rutaRestaurante } from '../src/rutas';

describe('resolverRuta', () => {
  it('la raíz es la página de inicio', () => {
    expect(resolverRuta('/', '')).toEqual({ pagina: 'inicio', id: null, redirigirA: null });
  });

  it('/?id=7 (QR antiguo) abre el restaurante 7 y redirige a /restaurante/7', () => {
    expect(resolverRuta('/', '?id=7')).toEqual({ pagina: 'restaurante', id: 7, redirigirA: '/restaurante/7' });
  });

  it('/index.html?id=2 también redirige al restaurante', () => {
    expect(resolverRuta('/index.html', '?id=2')).toEqual({ pagina: 'restaurante', id: 2, redirigirA: '/restaurante/2' });
  });

  it('/index.html sin id lleva al inicio', () => {
    expect(resolverRuta('/index.html', '')).toEqual({ pagina: 'inicio', id: null, redirigirA: '/' });
  });

  it('/index.php?id=N (QR de la versión PHP) redirige al restaurante', () => {
    expect(resolverRuta('/index.php', '?id=1')).toEqual({ pagina: 'restaurante', id: 1, redirigirA: '/restaurante/1' });
    expect(resolverRuta('/index.php/', '?id=12')).toEqual({ pagina: 'restaurante', id: 12, redirigirA: '/restaurante/12' });
  });

  it('/index.php sin id lleva al inicio', () => {
    expect(resolverRuta('/index.php', '')).toEqual({ pagina: 'inicio', id: null, redirigirA: '/' });
    expect(resolverRuta('/index.php', '?otro=1')).toEqual({ pagina: 'inicio', id: null, redirigirA: '/' });
  });

  it('/index.php?id= con un valor inválido es no encontrado', () => {
    for (const valor of ['abc', '0', "1' OR '1'='1", '']) {
      expect(resolverRuta('/index.php', `?id=${encodeURIComponent(valor)}`)).toEqual({ pagina: 'no-encontrado', id: null, redirigirA: null });
    }
  });

  it('/?id= con un valor inválido es no encontrado', () => {
    for (const valor of ['abc', '0', '-1', '1 OR 1=1', '1.5', '', '0007', '1234567890']) {
      expect(resolverRuta('/', `?id=${encodeURIComponent(valor)}`).pagina).toBe('no-encontrado');
    }
  });

  it('/restaurante/N con un id válido', () => {
    expect(resolverRuta('/restaurante/1', '')).toEqual({ pagina: 'restaurante', id: 1, redirigirA: null });
    expect(resolverRuta('/restaurante/42/', '')).toEqual({ pagina: 'restaurante', id: 42, redirigirA: null });
  });

  it('/restaurante/abc, /restaurante/0 y otros ids inválidos son no encontrado', () => {
    for (const camino of ['/restaurante/abc', '/restaurante/0', '/restaurante/007', '/restaurante/-3', '/restaurante/1e3', '/restaurante/', '/restaurante', '/restaurante/1/extra']) {
      expect(resolverRuta(camino, '')).toEqual({ pagina: 'no-encontrado', id: null, redirigirA: null });
    }
  });

  it('/cuenta (con o sin barra final) es la página de la cuenta', () => {
    expect(resolverRuta('/cuenta', '')).toEqual({ pagina: 'cuenta', id: null, redirigirA: null });
    expect(resolverRuta('/cuenta/', '')).toEqual({ pagina: 'cuenta', id: null, redirigirA: null });
  });

  it('cualquier otra ruta es no encontrado', () => {
    for (const camino of ['/otra', '/Cuenta', '/cuenta/otra', '/restaurantes', '/admin', '/index.htm', '/Index.php', '/admin/index.php']) {
      expect(resolverRuta(camino, '').pagina).toBe('no-encontrado');
    }
  });

  it('el parámetro id solo cuenta en la raíz', () => {
    expect(resolverRuta('/cuenta', '?id=3')).toEqual({ pagina: 'cuenta', id: null, redirigirA: null });
  });
});

describe('rutaRestaurante', () => {
  it('arma la dirección canónica', () => {
    expect(rutaRestaurante(5)).toBe('/restaurante/5');
  });
});

describe('esRutaInterna', () => {
  it('acepta rutas del mismo sitio', () => {
    expect(esRutaInterna('/')).toBe(true);
    expect(esRutaInterna('/cuenta')).toBe(true);
    expect(esRutaInterna('/restaurante/1')).toBe(true);
  });

  it('rechaza otros dominios y esquemas', () => {
    for (const destino of ['//otro.com', '/\\otro.com', 'https://otro.com', 'javascript:alert(1)', 'cuenta', '']) {
      expect(esRutaInterna(destino)).toBe(false);
    }
  });
});
