import { useState } from "react";
import { api, mensajeDeError, type Usuario } from "../api";
import { LARGO_CAMPO_PASSWORD, validarLogin } from "../validacion";
import { Aviso } from "./Aviso";
import { Registro } from "./Registro";

interface Props {
  usuario: Usuario | null;
  onCambio: (usuario: Usuario | null) => void;
}

export function Sesion({ usuario, onCambio }: Props) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [registrando, setRegistrando] = useState(false);

  async function entrar(evento: React.FormEvent) {
    evento.preventDefault();
    setError(null);
    const problema = validarLogin(email, password);
    if (problema) {
      setError(problema);
      return;
    }
    setEnviando(true);
    try {
      const u = await api.login(email.trim(), password);
      setPassword("");
      onCambio(u);
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setEnviando(false);
    }
  }

  async function salir() {
    setError(null);
    setEnviando(true);
    try {
      await api.logout();
      onCambio(null);
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setEnviando(false);
    }
  }

  if (usuario) {
    return (
      <div className="sesion">
        <span className="sesion-hola">
          Hola, <strong>{usuario.nombre}</strong>
        </span>
        <button
          type="button"
          className="boton boton-secundario"
          onClick={salir}
          disabled={enviando}
        >
          {enviando ? "Cerrando…" : "Cerrar sesión"}
        </button>
        {error && <Aviso tipo="error">{error}</Aviso>}
      </div>
    );
  }

  return (
    <>
      <form className="sesion sesion-form" onSubmit={entrar} noValidate>
        <label>
          <span>Correo</span>
          <input
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            maxLength={254}
            required
          />
        </label>
        <label>
          <span>Contraseña</span>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            maxLength={LARGO_CAMPO_PASSWORD}
            required
          />
        </label>
        <button type="submit" className="boton" disabled={enviando}>
          {enviando ? "Entrando…" : "Iniciar sesión"}
        </button>
        <button
          type="button"
          className="boton boton-secundario"
          onClick={() => setRegistrando(true)}
          disabled={enviando}
        >
          Crear cuenta
        </button>
        {error && (
          <Aviso tipo="error" onCerrar={() => setError(null)}>
            {error}
          </Aviso>
        )}
      </form>
      {/* Fuera del formulario de login: su envío no debe disparar el login */}
      {registrando && (
        <Registro
          onCerrar={() => setRegistrando(false)}
          onCreada={(u) => {
            setRegistrando(false);
            onCambio(u);
          }}
        />
      )}
    </>
  );
}
