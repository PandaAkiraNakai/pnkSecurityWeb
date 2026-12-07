import { useEffect, useState } from 'react';
import { api, mensajeDeError, type RestauranteResumen } from '../api';
import { Aviso } from '../components/Aviso';
import { Enlace } from '../components/Enlace';
import { Imagen } from '../components/Imagen';
import { useTitulo } from '../router';
import { rutaRestaurante } from '../rutas';
import { textoPlatos } from '../validacion';

export function Inicio() {
  const [restaurantes, setRestaurantes] = useState<RestauranteResumen[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useTitulo('Restaurantes');

  useEffect(() => {
    let vigente = true;
    api
      .restaurantes()
      .then((lista) => {
        if (vigente) setRestaurantes(lista);
      })
      .catch((e: unknown) => {
        if (vigente) setError(mensajeDeError(e));
      });
    return () => {
      vigente = false;
    };
  }, []);

  return (
    <>
      <div className="encabezado-pagina">
        <h1 className="titulo-pagina">Restaurantes</h1>
        <p>Elige un restaurante para ver su carta, armar tu pedido y dejar tu comentario.</p>
      </div>

      {error && <Aviso tipo="error">{error}</Aviso>}
      {!error && restaurantes === null && <p className="vacio">Cargando restaurantes…</p>}
      {restaurantes?.length === 0 && <p className="vacio">Todavía no hay restaurantes publicados.</p>}

      {restaurantes && restaurantes.length > 0 && (
        <ul className="grilla-restaurantes">
          {restaurantes.map((r) => (
            <li key={r.id}>
              <Enlace className="tarjeta-restaurante" href={rutaRestaurante(r.id)}>
                <Imagen idRestaurante={r.id} foto={r.foto} alt="" className="tarjeta-restaurante-foto" respaldo="/img/logo.png" />
                <div className="tarjeta-restaurante-cuerpo">
                  <h2>{r.nombre}</h2>
                  {r.direccion && <p className="tarjeta-restaurante-direccion">📍 {r.direccion}</p>}
                  <p className={r.platos > 0 ? 'tarjeta-restaurante-platos' : 'tarjeta-restaurante-platos vacio'}>
                    {textoPlatos(r.platos)}
                  </p>
                </div>
              </Enlace>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
