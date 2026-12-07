import { describe, expect, it } from 'vitest';
import type { ItemPedido } from '../src/api';
import { cantidadAjustada, cantidadEnPedido, etiquetaEstado, MAX_CANTIDAD, pedidoVacio, unidadesEnPedido } from '../src/pedido';
import { formatearPrecio, textoPlatos } from '../src/validacion';

const items: ItemPedido[] = [
  { itemId: 3, nombre: 'Lomo a lo pobre', precio: 12500, cantidad: 2, subtotal: 25000 },
  { itemId: 8, nombre: 'Jugo natural', precio: 3500, cantidad: 1, subtotal: 3500 },
];

describe('pedido', () => {
  it('un pedido vacío no tiene id, ítems ni total', () => {
    expect(pedidoVacio(4)).toEqual({ id: null, restauranteId: 4, estado: 'abierto', items: [], total: 0 });
  });

  it('cuenta las unidades de un plato y del pedido completo', () => {
    expect(cantidadEnPedido(items, 3)).toBe(2);
    expect(cantidadEnPedido(items, 99)).toBe(0);
    expect(unidadesEnPedido(items)).toBe(3);
    expect(unidadesEnPedido([])).toBe(0);
  });

  it('las cantidades no bajan de 0 ni pasan del máximo de la API', () => {
    expect(MAX_CANTIDAD).toBe(20);
    expect(cantidadAjustada(1, -1)).toBe(0);
    expect(cantidadAjustada(0, -1)).toBe(0);
    expect(cantidadAjustada(19, 1)).toBe(20);
    expect(cantidadAjustada(20, 1)).toBe(20);
  });

  it('nombra el estado del pedido', () => {
    expect(etiquetaEstado('enviado')).toBe('Enviado al garzón');
    expect(etiquetaEstado('abierto')).toBe('Sin enviar');
  });

  it('el total que entrega la API se muestra en pesos chilenos', () => {
    expect(formatearPrecio(28500)).toContain('28.500');
    expect(formatearPrecio(28500)).toContain('$');
  });
});

describe('textoPlatos', () => {
  it('muestra la cantidad de platos o que la carta está en preparación', () => {
    expect(textoPlatos(0)).toBe('Carta en preparación');
    expect(textoPlatos(1)).toBe('1 plato');
    expect(textoPlatos(12)).toBe('12 platos');
  });
});
