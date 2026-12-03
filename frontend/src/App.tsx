import { useCallback, useEffect, useRef, useState } from 'react';
import { api, esSinSesion, mensajeDeError, type Usuario } from './api';
import { Aviso } from './components/Aviso';
import { Enlace } from './components/Enlace';
import { Sesion } from './components/Sesion';
import { Cuenta } from './paginas/Cuenta';
import { Inicio } from './paginas/Inicio';
import { NoEncontrado } from './paginas/NoEncontrado';
import { PaginaRestaurante } from './paginas/PaginaRestaurante';
import { navegar, useUbicacion } from './router';
import { resolverRuta, RUTA_CUENTA, RUTA_INICIO, type Ruta } from './rutas';

export default function App() {
  const { pathname, search } = useUbicacion();
  const ruta = resolverRuta(pathname, search);
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  // Hasta saber si hay sesión no se muestran avisos de «inicia sesión»
  const [sesionLista, setSesionLista] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Sube cada vez que la sesión cambia en esta pestaña (entrar, salir, crear cuenta, expirar).
  // Una consulta a /auth/yo que empezó antes llega tarde y no debe pisar ese cambio.
  const versionSesion = useRef(0);
  const usuarioActual = useRef<Usuario | null>(null);

  useEffect(() => {
    usuarioActual.current = usuario;
  }, [usuario]);

  const cambiarUsuario = useCallback((u: Usuario | null) => {
    versionSesion.current++;
    setUsuario(u);
  }, []);

  useEffect(() => {
    const version = versionSesion.current;
    api
      .yo()
      .then((u) => {
        if (version === versionSesion.current) setUsuario(u);
      })
      .catch((e: unknown) => {
        // 401 = sin sesión, es lo normal al entrar
        if (!esSinSesion(e)) setError(mensajeDeError(e));
      })
      .finally(() => setSesionLista(true));
  }, []);

  // Al volver a la pestaña se revisa la sesión: pudo cerrarse, expirar o cambiar de usuario en
  // otra pestaña (la cookie es la misma para todas). Las páginas se montan con key por usuario,
  // así que al cambiar se vuelven a pedir sus datos.
  useEffect(() => {
    let consultando = false;
    let ultima = 0;

    function revisar() {
      if (document.visibilityState !== 'visible' || consultando) return;
      // visibilitychange y focus suelen llegar juntos: basta una consulta
      if (Date.now() - ultima < 2000) return;
      consultando = true;
      ultima = Date.now();
      const version = versionSesion.current;
      api
        .yo()
        .then((u) => {
          if (version !== versionSesion.current) return;
          const antes = usuarioActual.current;
          if (antes?.id === u.id && antes.nombre === u.nombre && antes.email === u.email) return;
          setUsuario(u);
          setError(null);
        })
        .catch((e: unknown) => {
          // Si falla la red se deja todo como está; solo un 401 dice que ya no hay sesión
          if (version !== versionSesion.current || !esSinSesion(e)) return;
          if (usuarioActual.current) {
            setUsuario(null);
            setError('Tu sesión terminó. Vuelve a iniciar sesión.');
          }
        })
        .finally(() => {
          consultando = false;
        });
    }

    document.addEventListener('visibilitychange', revisar);
    window.addEventListener('focus', revisar);
    return () => {
      document.removeEventListener('visibilitychange', revisar);
      window.removeEventListener('focus', revisar);
    };
  }, []);

  // Los QR antiguos (/?id=N) quedan en la barra como /restaurante/N, sin recargar
  useEffect(() => {
    if (ruta.redirigirA) navegar(ruta.redirigirA, { reemplazar: true });
  }, [ruta.redirigirA]);

  const sesionVencida = useCallback(() => {
    cambiarUsuario(null);
    setError('Tu sesión expiró. Vuelve a iniciar sesión.');
  }, [cambiarUsuario]);

  return (
    <>
      <header className="cabecera">
        <div className="contenedor cabecera-contenido">
          <div className="cabecera-izquierda">
            <Enlace className="marca" href={RUTA_INICIO}>
              <img src="/img/logo.png" alt="" className="marca-logo" />
              <span>PNKSecurity</span>
            </Enlace>
            <nav className="navegacion" aria-label="Principal">
              <Enlace href={RUTA_INICIO} aria-current={ruta.pagina === 'inicio' ? 'page' : undefined}>
                Restaurantes
              </Enlace>
              {usuario && (
                <Enlace href={RUTA_CUENTA} aria-current={ruta.pagina === 'cuenta' ? 'page' : undefined}>
                  Mi cuenta
                </Enlace>
              )}
            </nav>
          </div>
          <Sesion
            usuario={usuario}
            onCambio={(u) => {
              cambiarUsuario(u);
              setError(null);
            }}
          />
        </div>
      </header>

      <main className="contenedor">
        {error && (
          <Aviso tipo="error" onCerrar={() => setError(null)}>
            {error}
          </Aviso>
        )}
        <Contenido ruta={ruta} usuario={usuario} sesionLista={sesionLista} onSesionVencida={sesionVencida} />
      </main>

      <footer className="pie contenedor">
        <p>PNKSecurity · Carta digital · Desarrollo Seguro, CI3064</p>
        <p className="pie-creditos">
          Fotos: «Spinatsuppe mit Croutons» de eat.de (
          <a href="https://creativecommons.org/licenses/by-sa/2.0/" rel="noopener noreferrer" target="_blank">CC BY-SA 2.0</a>) y «Restaurant on Stromboli» de
          kuhnmi (<a href="https://creativecommons.org/licenses/by/2.0/" rel="noopener noreferrer" target="_blank">CC BY 2.0</a>), vía
          Wikimedia Commons. Detalle en <a href="/imagenes/CREDITOS.md">CREDITOS.md</a>.
        </p>
      </footer>
    </>
  );
}

interface PropsContenido {
  ruta: Ruta;
  usuario: Usuario | null;
  sesionLista: boolean;
  onSesionVencida: () => void;
}

function Contenido({ ruta, usuario, sesionLista, onSesionVencida }: PropsContenido) {
  switch (ruta.pagina) {
    case 'inicio':
      return <Inicio />;
    case 'restaurante':
      return ruta.id === null ? (
        <NoEncontrado />
      ) : (
        <PaginaRestaurante key={ruta.id} id={ruta.id} usuario={usuario} sesionLista={sesionLista} onSesionVencida={onSesionVencida} />
      );
    case 'cuenta':
      return <Cuenta usuario={usuario} sesionLista={sesionLista} onSesionVencida={onSesionVencida} />;
    case 'no-encontrado':
      return <NoEncontrado />;
  }
}
