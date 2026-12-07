import type { Restaurante } from '../api';
import { MAX_CANTIDAD } from '../pedido';
import { formatearPrecio } from '../validacion';
import { Imagen } from './Imagen';

/** Solo llega con sesión iniciada: sin ella la carta no muestra el botón «Agregar». */
export interface AccionesPedido {
  cantidadDe: (itemId: number) => number;
  onAgregar: (itemId: number) => void;
  deshabilitado: boolean;
}

interface Props {
  restaurante: Restaurante;
  pedido?: AccionesPedido;
}

export function CartaRestaurante({ restaurante, pedido }: Props) {
  const { id } = restaurante;
  const conItems = restaurante.cartas.filter((c) => c.categorias.some((cat) => cat.items.length > 0));

  return (
    <section className="tarjeta">
      <div className="restaurante">
        <Imagen idRestaurante={id} foto={restaurante.foto} alt={restaurante.nombre} className="restaurante-foto" respaldo="/img/logo.png" />
        <div>
          <h2>{restaurante.nombre}</h2>
          <ul className="restaurante-datos">
            {restaurante.direccion && <li>📍 {restaurante.direccion}</li>}
            {restaurante.fono && <li>📞 {restaurante.fono}</li>}
            {restaurante.email && <li>✉️ {restaurante.email}</li>}
          </ul>
        </div>
      </div>

      <h2 className="titulo-seccion">Carta</h2>
      {conItems.length === 0 && <p className="vacio">Este restaurante todavía no tiene productos en su carta.</p>}
      {conItems.map((carta) => (
        <div key={carta.id} className="carta">
          <h3>{carta.nombre}</h3>
          {carta.categorias
            .filter((cat) => cat.items.length > 0)
            .map((cat) => (
              <div key={cat.id} className="categoria">
                <h4>{cat.nombre}</h4>
                <ul className="items">
                  {cat.items.map((item) => (
                    <li key={item.id} className={item.destacado ? 'item item-destacado' : 'item'}>
                      <Imagen idRestaurante={id} foto={item.foto} alt={item.nombre} className="item-foto" />
                      <div className="item-cuerpo">
                        <div className="item-cabecera">
                          <span className="item-nombre">
                            {item.nombre}
                            {item.destacado && <span className="etiqueta">Destacado</span>}
                          </span>
                          {item.precio != null && <span className="item-precio">{formatearPrecio(item.precio)}</span>}
                        </div>
                        {item.descripcion && <p className="item-descripcion">{item.descripcion}</p>}
                        {item.observaciones && <p className="item-observaciones">{item.observaciones}</p>}
                        {item.tiempo && <p className="item-tiempo">⏱ {item.tiempo}</p>}
                        {pedido && item.precio != null && (
                          <BotonAgregar
                            nombre={item.nombre}
                            cantidad={pedido.cantidadDe(item.id)}
                            deshabilitado={pedido.deshabilitado}
                            onAgregar={() => pedido.onAgregar(item.id)}
                          />
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
        </div>
      ))}
    </section>
  );
}

interface PropsBoton {
  nombre: string;
  cantidad: number;
  deshabilitado: boolean;
  onAgregar: () => void;
}

function BotonAgregar({ nombre, cantidad, deshabilitado, onAgregar }: PropsBoton) {
  return (
    <div className="item-acciones">
      {cantidad > 0 && <span className="item-en-pedido">En tu pedido: {cantidad}</span>}
      <button
        type="button"
        className="boton boton-chico"
        onClick={onAgregar}
        disabled={deshabilitado || cantidad >= MAX_CANTIDAD}
        aria-label={`Agregar ${nombre} a tu pedido`}
      >
        Agregar
      </button>
    </div>
  );
}
