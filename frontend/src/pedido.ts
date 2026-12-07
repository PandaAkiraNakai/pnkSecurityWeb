// Ayudas puras para el pedido. Los precios, subtotales y el total los calcula siempre la API
// con los precios de la carta; aquí solo se cuentan unidades y se acotan las cantidades.
import type { ItemPedido, Pedido, PedidoHistorial } from './api';

/** Máximo de unidades de un mismo plato; la API aplica el mismo límite. */
export const MAX_CANTIDAD = 20;

export function pedidoVacio(restauranteId: number): Pedido {
  return { id: null, restauranteId, estado: 'abierto', items: [], total: 0 };
}

export function cantidadEnPedido(items: readonly ItemPedido[], itemId: number): number {
  return items.find((i) => i.itemId === itemId)?.cantidad ?? 0;
}

export function unidadesEnPedido(items: readonly ItemPedido[]): number {
  return items.reduce((suma, i) => suma + i.cantidad, 0);
}

/** Suma o resta unidades sin salir del rango 0..MAX_CANTIDAD. */
export function cantidadAjustada(actual: number, cambio: number): number {
  return Math.min(MAX_CANTIDAD, Math.max(0, actual + cambio));
}

export function etiquetaEstado(estado: PedidoHistorial['estado']): string {
  return estado === 'enviado' ? 'Enviado al garzón' : 'Sin enviar';
}
