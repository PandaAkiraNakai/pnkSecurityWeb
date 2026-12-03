import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, mensajeDeError, type Usuario } from '../api';
import { LARGO_CAMPO_PASSWORD, MIN_PASSWORD, validarRegistro } from '../validacion';
import { Aviso } from './Aviso';

// Lo que se puede alcanzar con Tab dentro de la ventana
const ENFOCABLES = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface Props {
  onCreada: (usuario: Usuario) => void;
  onCerrar: () => void;
}

// Ventana para crear una cuenta. La API vuelve a validar todo, guarda solo el hash de la
// contraseña y, si sale bien, deja la sesión iniciada con su cookie HttpOnly.
export function Registro({ onCreada, onCerrar }: Props) {
  const [datos, setDatos] = useState({ nombre: '', email: '', password: '', repetir: '' });
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const primerCampo = useRef<HTMLInputElement>(null);
  const ventana = useRef<HTMLDivElement>(null);
  const cerrar = useRef(onCerrar);
  const enviandoRef = useRef(enviando);

  useEffect(() => {
    cerrar.current = onCerrar;
  }, [onCerrar]);

  useEffect(() => {
    enviandoRef.current = enviando;
  }, [enviando]);

  // Al abrir (una sola vez, no en cada tecla): foco en el primer campo, Escape para cerrar y
  // Tab / Shift+Tab sin salir de la ventana. Al cerrar, el foco vuelve a donde estaba
  // (el botón «Crear cuenta»), para que con teclado o lector de pantalla no se pierda.
  useEffect(() => {
    const anterior = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    primerCampo.current?.focus();

    const alPresionar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Mientras se crea la cuenta no se cierra: la respuesta dejaría la sesión iniciada igual
        if (!enviandoRef.current) cerrar.current();
        return;
      }
      if (e.key !== 'Tab' || !ventana.current) return;
      const enfocables = Array.from(ventana.current.querySelectorAll<HTMLElement>(ENFOCABLES));
      const primero = enfocables[0];
      const ultimo = enfocables[enfocables.length - 1];
      if (!primero || !ultimo) return;
      const activo = document.activeElement;
      const fuera = !(activo instanceof Node) || !ventana.current.contains(activo);
      if (e.shiftKey && (fuera || activo === primero)) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && (fuera || activo === ultimo)) {
        e.preventDefault();
        primero.focus();
      }
    };
    window.addEventListener('keydown', alPresionar);
    return () => {
      window.removeEventListener('keydown', alPresionar);
      if (anterior?.isConnected) anterior.focus();
    };
  }, []);

  const cambiar = (campo: keyof typeof datos) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setDatos((d) => ({ ...d, [campo]: e.target.value }));

  async function crear(evento: React.FormEvent) {
    evento.preventDefault();
    evento.stopPropagation();
    setError(null);
    const problema = validarRegistro(datos);
    if (problema) {
      setError(problema);
      return;
    }
    setEnviando(true);
    try {
      const u = await api.registro({ nombre: datos.nombre.trim(), email: datos.email.trim(), password: datos.password });
      onCreada(u);
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setEnviando(false);
    }
  }

  // Clic fuera de la ventana: cierra, salvo mientras se envía. preventDefault evita que el
  // navegador mande el foco a <body> justo después de devolverlo al botón «Crear cuenta».
  function alPresionarFondo(e: React.MouseEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    if (!enviando) onCerrar();
  }

  // Portal a <body>: la ventana no queda dentro del formulario de login (formularios anidados)
  return createPortal(
    <div className="modal-fondo" onMouseDown={alPresionarFondo}>
      <div ref={ventana} className="modal" role="dialog" aria-modal="true" aria-labelledby="registro-titulo">
        <h2 id="registro-titulo">Crear cuenta</h2>
        <p className="modal-ayuda">Con tu cuenta puedes comentar en la carta de cada restaurante.</p>
        <form className="registro-form" onSubmit={crear} noValidate>
          <label>
            <span>Nombre</span>
            <input ref={primerCampo} autoComplete="name" value={datos.nombre} onChange={cambiar('nombre')} maxLength={60} required />
          </label>
          <label>
            <span>Correo</span>
            <input type="email" autoComplete="email" value={datos.email} onChange={cambiar('email')} maxLength={254} required />
          </label>
          <label>
            <span>Contraseña</span>
            <input type="password" autoComplete="new-password" value={datos.password} onChange={cambiar('password')} maxLength={LARGO_CAMPO_PASSWORD} required />
            <small>Mínimo {MIN_PASSWORD} caracteres; no uses tu correo.</small>
          </label>
          <label>
            <span>Repite la contraseña</span>
            <input type="password" autoComplete="new-password" value={datos.repetir} onChange={cambiar('repetir')} maxLength={LARGO_CAMPO_PASSWORD} required />
          </label>
          {error && (
            <Aviso tipo="error" onCerrar={() => setError(null)}>
              {error}
            </Aviso>
          )}
          <div className="modal-acciones">
            <button type="button" className="boton boton-secundario" onClick={onCerrar} disabled={enviando}>
              Cancelar
            </button>
            <button type="submit" className="boton" disabled={enviando}>
              {enviando ? 'Creando…' : 'Crear cuenta'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
