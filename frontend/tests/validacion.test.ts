import { describe, expect, it } from 'vitest';
import {
  correoValido,
  formatearPrecio,
  LARGO_CAMPO_PASSWORD,
  MAX_PASSWORD_LOGIN,
  validarComentario,
  validarLogin,
  validarRegistro,
} from '../src/validacion';

describe('validarComentario', () => {
  it('rechaza un comentario vacío', () => {
    expect(validarComentario('')).toBe('Escribe un comentario');
  });

  it('rechaza un comentario con solo espacios', () => {
    expect(validarComentario('   \n\t ')).toBe('Escribe un comentario');
  });

  it('acepta exactamente 500 caracteres', () => {
    expect(validarComentario('a'.repeat(500))).toBeNull();
  });

  it('rechaza 501 caracteres', () => {
    expect(validarComentario('a'.repeat(501))).toBe('Máximo 500 caracteres');
  });

  it('cuenta el largo después de quitar los espacios de los extremos', () => {
    expect(validarComentario(`  ${'a'.repeat(500)}  `)).toBeNull();
  });

  it('acepta un texto normal', () => {
    expect(validarComentario('Muy rico el lomo a lo pobre')).toBeNull();
  });
});

describe('formatearPrecio', () => {
  it('usa separador de miles chileno', () => {
    expect(formatearPrecio(12500)).toContain('12.500');
  });

  it('no muestra decimales', () => {
    expect(formatearPrecio(3500)).not.toMatch(/,\d/);
  });
});


describe('validarRegistro', () => {
  const base = { nombre: 'Camila Pérez', email: 'camila@pnk.test', password: 'Una-clave-larga-1', repetir: 'Una-clave-larga-1' };
  it('acepta datos válidos (con tildes y ñ en el nombre)', () => {
    expect(validarRegistro(base)).toBeNull();
    expect(validarRegistro({ ...base, nombre: 'Íñigo O’Higgins-Muñoz' })).toBeNull();
  });
  it('rechaza nombre corto o con símbolos', () => {
    expect(validarRegistro({ ...base, nombre: 'C' })).toMatch(/al menos 2/);
    expect(validarRegistro({ ...base, nombre: '<b>Hola</b>' })).toMatch(/solo puede tener letras/);
  });
  it('rechaza correo inválido', () => {
    expect(validarRegistro({ ...base, email: 'camila' })).toBe('Correo inválido');
  });
  it('avisa (no corta) una contraseña pegada de más de 72 bytes', () => {
    const larga = 'Una-clave-larga-1'.repeat(10); // 170 caracteres, menos que el maxLength del campo
    expect(larga.length).toBeLessThan(LARGO_CAMPO_PASSWORD);
    expect(validarRegistro({ ...base, password: larga, repetir: larga })).toBe('La contraseña es demasiado larga (máximo 72 bytes)');
    const justa = 'a1-'.repeat(24); // 72 bytes exactos
    expect(validarRegistro({ ...base, password: justa, repetir: justa })).toBeNull();
    expect(validarRegistro({ ...base, password: `${justa}x`, repetir: `${justa}x` })).toMatch(/máximo 72 bytes/);
  });
  it('rechaza contraseña corta, larga en bytes, con el correo o que no coincide', () => {
    expect(validarRegistro({ ...base, password: 'corta', repetir: 'corta' })).toMatch(/al menos 10/);
    expect(validarRegistro({ ...base, password: 'ñ'.repeat(37), repetir: 'ñ'.repeat(37) })).toMatch(/72 bytes/);
    expect(validarRegistro({ ...base, password: 'camila-2026-x', repetir: 'camila-2026-x' })).toMatch(/correo/);
    expect(validarRegistro({ ...base, repetir: 'otra-cosa-123' })).toBe('Las contraseñas no coinciden');
  });
});

// Casos comprobados contra z.email() de zod 4.6.7 (el que usa la API): mismo resultado aquí
describe('correoValido', () => {
  it('acepta los correos que la API acepta', () => {
    for (const correo of [
      'camila@pnk.test',
      'alondra@pnk.test',
      'nombre.apellido@sub.dominio.cl',
      'a+etiqueta@correo.cl',
      "o'higgins@correo.cl",
      'guion-bajo_1@a1.com',
      'a@b-.com',
      'CAMILA@PNK.TEST',
      '  camila@pnk.test  ',
    ]) {
      expect(correoValido(correo), correo).toBe(true);
    }
  });

  it('rechaza los correos que la API rechaza (aunque tengan arroba y punto)', () => {
    for (const correo of [
      'camila',
      'camila@pnk',
      'camila@localhost',
      'a..b@pnk.test',
      '.camila@pnk.test',
      'camila.@pnk.test',
      'camila@pnk.t',
      'camila@-pnk.test',
      'camila@pnk..test',
      'camila@pnk.test.',
      'camila@pnk.c1',
      'camila@pnk_x.test',
      'ñandú@pnk.test',
      'camila@pñk.test',
      'cami la@pnk.test',
      'camila@@pnk.test',
      '"camila"@pnk.test',
      'camila@[127.0.0.1]',
      '<b>@pnk.test',
    ]) {
      expect(correoValido(correo), correo).toBe(false);
    }
  });

  it('rechaza correos de más de 254 caracteres', () => {
    const dominio = `${'a'.repeat(60)}.${'b'.repeat(60)}.${'c'.repeat(60)}.cl`;
    expect(correoValido(`${'x'.repeat(254 - dominio.length - 1)}@${dominio}`)).toBe(true);
    expect(correoValido(`${'x'.repeat(255 - dominio.length - 1)}@${dominio}`)).toBe(false);
  });

  it('validarRegistro usa la misma regla', () => {
    const base = { nombre: 'Camila Pérez', password: 'Una-clave-larga-1', repetir: 'Una-clave-larga-1' };
    expect(validarRegistro({ ...base, email: 'camila@pnk' })).toBe('Correo inválido');
    expect(validarRegistro({ ...base, email: 'a..b@pnk.test' })).toBe('Correo inválido');
    expect(validarRegistro({ ...base, email: 'camila.perez@pnk.test' })).toBeNull();
  });
});

describe('validarLogin', () => {
  it('pide correo y contraseña', () => {
    expect(validarLogin('', 'algo')).toBe('Ingresa tu correo y tu contraseña');
    expect(validarLogin('   ', 'algo')).toBe('Ingresa tu correo y tu contraseña');
    expect(validarLogin('alondra@pnk.test', '')).toBe('Ingresa tu correo y tu contraseña');
  });

  it('acepta hasta 72 caracteres, igual que la API', () => {
    expect(MAX_PASSWORD_LOGIN).toBe(72);
    expect(validarLogin('alondra@pnk.test', 'x'.repeat(72))).toBeNull();
    expect(validarLogin('alondra@pnk.test', 'x'.repeat(73))).toBe('La contraseña es demasiado larga (máximo 72 caracteres)');
  });
});
