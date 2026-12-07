import type { Usuario } from '../api';
import { cantidadAjustada, MAX_CANTIDAD, unidadesEnPedido } from '../pedido';
import type { EstadoPedido } from '../usePedido';
import { formatearFecha, formatearPrecio } from '../validacion';
import { Aviso } from './Aviso';

interface Props {
  usuario: Usuario | null;
  sesionLista: boolean;
  estado: EstadoPedido;
}

export function PanelPedido({ usuario, sesionLista, estado }: Props) {
  const { pedido, cargando, errorCarga, ocupado, error, enviado } = estado;
  const unidades = pedido ? unidadesEnPedido(pedido.items) : 0;
  // Solo se puede cambiar un pedido que llegó bien de la API y sin otra acción en curso
  const bloqueado = ocupado || cargando || pedido === null;

  function vaciar() {
    if (window.confirm('¿Quitar todos los platos de tu pedido?')) void estado.vaciar();
  }

  function enviar() {
    if (pedido && window.confirm(`¿Enviar el pedido al garzón? Total: ${formatearPrecio(pedido.total)}`)) void estado.enviar();
  }

  return (
    <section className="tarjeta pedido" aria-labelledby="pedido-titulo">
      <div className="titulo-con-accion">
        <h2 className="titulo-seccion" id="pedido-titulo">
          Tu pedido
        </h2>
        {unidades > 0 && (
          <span className="insignia" aria-label={`${unidades} unidades en tu pedido`}>
            {unidades}
          </span>
        )}
      </div>

      {enviado && (
        <Aviso tipo="exito" onCerrar={estado.cerrarEnviado}>
          ¡Listo! Tu pedido <strong>N° {enviado.id}</strong> fue enviado al garzón. Total: {formatearPrecio(enviado.total)} ·{' '}
          <time dateTime={enviado.enviado}>{formatearFecha(enviado.enviado)}</time>
        </Aviso>
      )}
      {error && (
        <Aviso tipo="error" onCerrar={estado.cerrarError}>
          {error}
        </Aviso>
      )}

      {!sesionLista ? (
        <p className="vacio">Cargando…</p>
      ) : !usuario ? (
        <Aviso tipo="info">Inicia sesión para armar tu pedido.</Aviso>
      ) : errorCarga ? (
        <div className="pedido-error-carga">
          <Aviso tipo="error">No se pudo cargar tu pedido: {errorCarga}</Aviso>
          <button type="button" className="boton boton-secundario" onClick={estado.recargar} disabled={cargando || ocupado}>
            Reintentar
          </button>
        </div>
      ) : cargando || pedido === null ? (
        <p className="vacio">Cargando tu pedido…</p>
      ) : pedido.items.length === 0 ? (
        <p className="vacio">Aún no agregas platos. Usa «Agregar» en la carta.</p>
      ) : (
        <>
          <ul className="pedido-items">
            {pedido.items.map((i) => (
              <li key={i.itemId} className="pedido-item">
                <div className="pedido-item-info">
                  <span className="pedido-item-nombre">{i.nombre}</span>
                  <span className="pedido-item-precio">{formatearPrecio(i.precio)} c/u</span>
                </div>
                <div className="cantidad">
                  <button
                    type="button"
                    className="boton boton-secundario boton-chico"
                    onClick={() => void estado.cambiarCantidad(i.itemId, cantidadAjustada(i.cantidad, -1))}
                    disabled={bloqueado}
                    aria-label={`Quitar una unidad de ${i.nombre}`}
                  >
                    −
                  </button>
                  <span className="cantidad-valor">{i.cantidad}</span>
                  <button
                    type="button"
                    className="boton boton-secundario boton-chico"
                    onClick={() => void estado.cambiarCantidad(i.itemId, cantidadAjustada(i.cantidad, 1))}
                    disabled={bloqueado || i.cantidad >= MAX_CANTIDAD}
                    aria-label={`Agregar una unidad de ${i.nombre}`}
                  >
                    +
                  </button>
                </div>
                <span className="pedido-item-subtotal">{formatearPrecio(i.subtotal)}</span>
              </li>
            ))}
          </ul>
          <div className="pedido-total">
            <span>Total</span>
            <strong>{formatearPrecio(pedido.total)}</strong>
          </div>
          <div className="pedido-acciones">
            <button type="button" className="boton boton-secundario" onClick={vaciar} disabled={bloqueado}>
              Vaciar
            </button>
            <button type="button" className="boton" onClick={enviar} disabled={bloqueado}>
              Enviar pedido al garzón
            </button>
          </div>
        </>
      )}
    </section>
  );
}
