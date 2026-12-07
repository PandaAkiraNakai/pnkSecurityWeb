import { useEffect, useState } from 'react';
import { api, ErrorApi, mensajeDeError, type Restaurante, type Usuario } from '../api';
import { Aviso } from '../components/Aviso';
import { CartaRestaurante } from '../components/CartaRestaurante';
import { Comentarios } from '../components/Comentarios';
import { PanelPedido } from '../components/PanelPedido';
import { cantidadAjustada, cantidadEnPedido } from '../pedido';
import { useTitulo } from '../router';
import { usePedido } from '../usePedido';
import { NoEncontrado } from './NoEncontrado';

interface Props {
  id: number;
  usuario: Usuario | null;
  sesionLista: boolean;
  onSesionVencida: () => void;
}

// App la monta con key = id: al pasar a otro restaurante el estado parte de cero
export function PaginaRestaurante({ id, usuario, sesionLista, onSesionVencida }: Props) {
  const [restaurante, setRestaurante] = useState<Restaurante | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [noEncontrado, setNoEncontrado] = useState(false);
  useTitulo(restaurante?.nombre ?? (noEncontrado ? 'No encontrado' : 'Carta'));

  useEffect(() => {
    let vigente = true;
    api
      .restaurante(id)
      .then((r) => {
        if (vigente) setRestaurante(r);
      })
      .catch((e: unknown) => {
        if (!vigente) return;
        if (e instanceof ErrorApi && e.status === 404) setNoEncontrado(true);
        else setError(mensajeDeError(e));
      });
    return () => {
      vigente = false;
    };
  }, [id]);

  if (noEncontrado) {
    return <NoEncontrado titulo="Restaurante no encontrado" texto="La carta que buscas no existe o ya no está disponible." />;
  }
  if (error) return <Aviso tipo="error">{error}</Aviso>;
  if (!restaurante) return <p className="vacio">Cargando la carta…</p>;

  // key = usuario: al iniciar o cerrar sesión el pedido se vuelve a pedir a la API
  return (
    <ContenidoRestaurante
      key={usuario?.id ?? 'sin-sesion'}
      restaurante={restaurante}
      usuario={usuario}
      sesionLista={sesionLista}
      onSesionVencida={onSesionVencida}
    />
  );
}

interface PropsContenido {
  restaurante: Restaurante;
  usuario: Usuario | null;
  sesionLista: boolean;
  onSesionVencida: () => void;
}

function ContenidoRestaurante({ restaurante, usuario, sesionLista, onSesionVencida }: PropsContenido) {
  const estado = usePedido(restaurante.id, usuario, onSesionVencida);
  const { pedido, ocupado, cargando } = estado;
  // Sin el pedido cargado (o si falló la carga) no se sabe cuánto hay de cada plato: «Agregar»
  // queda deshabilitado en vez de suponer 0 y pisar la cantidad guardada
  const cantidadDe = (itemId: number) => (pedido ? cantidadEnPedido(pedido.items, itemId) : 0);

  return (
    <div className="columnas">
      <CartaRestaurante
        restaurante={restaurante}
        pedido={
          usuario
            ? {
                cantidadDe,
                onAgregar: (itemId) => {
                  if (pedido) void estado.cambiarCantidad(itemId, cantidadAjustada(cantidadDe(itemId), 1));
                },
                deshabilitado: ocupado || cargando || pedido === null,
              }
            : undefined
        }
      />
      <div className="columna-lateral">
        <PanelPedido usuario={usuario} sesionLista={sesionLista} estado={estado} />
        <Comentarios idRestaurante={restaurante.id} usuario={usuario} onSesionVencida={onSesionVencida} />
      </div>
    </div>
  );
}
