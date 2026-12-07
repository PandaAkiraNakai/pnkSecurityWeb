import { useEffect, useRef, useState } from 'react';
import { api, esSinSesion, mensajeDeError, type Usuario } from '../api';
import { Aviso } from '../components/Aviso';
import { Enlace } from '../components/Enlace';
import { etiquetaEstado } from '../pedido';
import { useTitulo } from '../router';
import { rutaRestaurante } from '../rutas';
import { formatearFecha, formatearPrecio } from '../validacion';

interface Props {
  usuario: Usuario | null;
  sesionLista: boolean;
  onSesionVencida: () => void;
}

export function Cuenta({ usuario, sesionLista, onSesionVencida }: Props) {
  useTitulo('Mi cuenta');

  return (
    <>
      <div className="encabezado-pagina">
        <h1 className="titulo-pagina">Mi cuenta</h1>
      </div>
      {!sesionLista ? (
        <p className="vacio">Cargando…</p>
      ) : !usuario ? (
        <section className="tarjeta no-encontrado">
          <h2>Inicia sesión</h2>
          <p>Para ver tus datos, tus comentarios y tus pedidos, inicia sesión con tu correo y contraseña en la parte superior o crea una cuenta.</p>
        </section>
      ) : (
        // key = usuario: si cambia la sesión, los datos se vuelven a pedir
        <DatosCuenta key={usuario.id} usuario={usuario} onSesionVencida={onSesionVencida} />
      )}
    </>
  );
}

interface Seccion<T> {
  datos: T[] | null;
  error: string | null;
}

// Pide una lista de la API (solo trae lo del usuario de la sesión)
function useLista<T>(cargar: () => Promise<T[]>, onSesionVencida: () => void): Seccion<T> {
  const [estado, setEstado] = useState<Seccion<T>>({ datos: null, error: null });
  const cargarRef = useRef(cargar);
  const vencidaRef = useRef(onSesionVencida);

  useEffect(() => {
    vencidaRef.current = onSesionVencida;
  }, [onSesionVencida]);

  useEffect(() => {
    let vigente = true;
    cargarRef
      .current()
      .then((datos) => {
        if (vigente) setEstado({ datos, error: null });
      })
      .catch((e: unknown) => {
        if (!vigente) return;
        setEstado({ datos: null, error: mensajeDeError(e) });
        if (esSinSesion(e)) vencidaRef.current();
      });
    return () => {
      vigente = false;
    };
  }, []);

  return estado;
}

function DatosCuenta({ usuario, onSesionVencida }: { usuario: Usuario; onSesionVencida: () => void }) {
  const comentarios = useLista(api.misComentarios, onSesionVencida);
  const pedidos = useLista(api.misPedidos, onSesionVencida);

  return (
    <div className="cuenta">
      <section className="tarjeta">
        <h2 className="titulo-seccion">Tus datos</h2>
        <dl className="datos-cuenta">
          <dt>Nombre</dt>
          <dd>{usuario.nombre}</dd>
          <dt>Correo</dt>
          <dd>{usuario.email || '—'}</dd>
        </dl>
      </section>

      <section className="tarjeta">
        <h2 className="titulo-seccion">Mis pedidos</h2>
        {pedidos.error && <Aviso tipo="error">{pedidos.error}</Aviso>}
        {!pedidos.error && pedidos.datos === null && <p className="vacio">Cargando tus pedidos…</p>}
        {pedidos.datos?.length === 0 && <p className="vacio">Todavía no tienes pedidos. Elige un restaurante y agrega platos desde su carta.</p>}
        {pedidos.datos && pedidos.datos.length > 0 && (
          <ul className="historial">
            {pedidos.datos.map((p) => (
              <li key={p.id} className="historial-item">
                <div className="historial-cabecera">
                  <strong>Pedido N° {p.id}</strong>
                  <span className={p.estado === 'enviado' ? 'estado estado-enviado' : 'estado estado-abierto'}>{etiquetaEstado(p.estado)}</span>
                </div>
                <p className="historial-meta">
                  <Enlace href={rutaRestaurante(p.restauranteId)}>{p.restaurante}</Enlace>
                  {' · '}
                  {p.enviado ? (
                    <>
                      Enviado el <time dateTime={p.enviado}>{formatearFecha(p.enviado)}</time>
                    </>
                  ) : (
                    <>
                      Creado el <time dateTime={p.creado}>{formatearFecha(p.creado)}</time>
                    </>
                  )}
                </p>
                <ul className="historial-items">
                  {p.items.map((i) => (
                    <li key={i.itemId}>
                      <span>
                        {i.cantidad} × {i.nombre}
                      </span>
                      <span>{formatearPrecio(i.subtotal)}</span>
                    </li>
                  ))}
                </ul>
                <div className="historial-total">
                  <span>Total</span>
                  <strong>{formatearPrecio(p.total)}</strong>
                </div>
                {p.estado === 'abierto' && (
                  <Enlace className="boton boton-secundario boton-chico" href={rutaRestaurante(p.restauranteId)}>
                    Continuar el pedido
                  </Enlace>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="tarjeta">
        <h2 className="titulo-seccion">Mis comentarios</h2>
        {comentarios.error && <Aviso tipo="error">{comentarios.error}</Aviso>}
        {!comentarios.error && comentarios.datos === null && <p className="vacio">Cargando tus comentarios…</p>}
        {comentarios.datos?.length === 0 && <p className="vacio">Todavía no has comentado ningún restaurante.</p>}
        {comentarios.datos && comentarios.datos.length > 0 && (
          <ul className="comentarios">
            {comentarios.datos.map((c) => (
              <li key={c.id} className="comentario comentario-propio">
                <div className="comentario-cabecera">
                  <Enlace href={rutaRestaurante(c.restauranteId)}>{c.restaurante}</Enlace>
                  <time dateTime={c.creado}>{formatearFecha(c.creado)}</time>
                </div>
                <p className="comentario-texto">{c.texto}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
