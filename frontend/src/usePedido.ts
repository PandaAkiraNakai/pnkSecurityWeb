// Estado del pedido abierto del usuario en un restaurante. Siempre se reemplaza por lo que
// responde la API, así que al recargar la página el pedido sigue igual.
// Quien lo usa debe montarlo con key = id del usuario: al cambiar la sesión parte de cero.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, esSinSesion, mensajeDeError, type Pedido, type PedidoEnviado, type Usuario } from './api';
import { pedidoVacio } from './pedido';

export interface EstadoPedido {
  /**
   * Lo que la API dice que está guardado, o null mientras no se sepa (cargando, sin sesión o
   * si falló la carga). Nunca se usa un pedido vacío de relleno: con él, «Agregar» mandaría
   * cantidad 1 y reemplazaría la cantidad que sí estaba guardada.
   */
  pedido: Pedido | null;
  cargando: boolean;
  /** Mensaje si no se pudo cargar el pedido; mientras tanto no se permite cambiarlo. */
  errorCarga: string | null;
  ocupado: boolean;
  error: string | null;
  enviado: PedidoEnviado | null;
  cerrarError: () => void;
  cerrarEnviado: () => void;
  recargar: () => void;
  cambiarCantidad: (itemId: number, cantidad: number) => Promise<void>;
  vaciar: () => Promise<void>;
  enviar: () => Promise<void>;
}

export function usePedido(idRestaurante: number, usuario: Usuario | null, onSesionVencida: () => void): EstadoPedido {
  const conSesion = usuario !== null;
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [cargando, setCargando] = useState(conSesion);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviado, setEnviado] = useState<PedidoEnviado | null>(null);
  // Evita dos cambios a la vez (dos clics rápidos en + mandarían la misma cantidad)
  const enCurso = useRef(false);
  const sesionVencida = useRef(onSesionVencida);
  // Número de la última consulta: una respuesta más antigua (o que llega tras desmontar) se descarta
  const ultimaConsulta = useRef(0);

  useEffect(() => {
    sesionVencida.current = onSesionVencida;
  }, [onSesionVencida]);

  // Guarda lo que respondió la API y deja sin efecto cualquier consulta que siga pendiente
  const guardar = useCallback((p: Pedido) => {
    ultimaConsulta.current += 1;
    setPedido(p);
    setErrorCarga(null);
    setCargando(false);
  }, []);

  // Pide a la API el pedido guardado. Si falla, el pedido queda como «no cargado» (null).
  const consultar = useCallback((): Promise<void> => {
    ultimaConsulta.current += 1;
    const numero = ultimaConsulta.current;
    return api.pedido(idRestaurante).then(
      (p) => {
        if (numero !== ultimaConsulta.current) return;
        setPedido(p);
        setErrorCarga(null);
        setCargando(false);
      },
      (e: unknown) => {
        if (numero !== ultimaConsulta.current) return;
        setPedido(null);
        setErrorCarga(mensajeDeError(e));
        setCargando(false);
        if (esSinSesion(e)) sesionVencida.current();
      },
    );
  }, [idRestaurante]);

  useEffect(() => {
    if (!conSesion) return;
    void consultar();
    return () => {
      // Al desmontar (o si el efecto se repite) la respuesta pendiente ya no se aplica
      ultimaConsulta.current += 1;
    };
  }, [consultar, conSesion]);

  function recargar() {
    if (!conSesion || enCurso.current) return;
    setErrorCarga(null);
    setCargando(true);
    void consultar();
  }

  async function ejecutar(accion: () => Promise<void>) {
    // Sin el pedido cargado no se sabe qué cantidades hay guardadas: no se cambia nada
    if (enCurso.current || pedido === null || cargando) return;
    enCurso.current = true;
    setOcupado(true);
    setError(null);
    try {
      await accion();
    } catch (e) {
      setError(mensajeDeError(e));
      if (esSinSesion(e)) {
        sesionVencida.current();
      } else {
        // La acción pudo aplicarse o no en el servidor (o el pedido cambió en otra pestaña):
        // se vuelve a pedir para no mostrar cantidades desfasadas. Sigue «ocupado» mientras tanto.
        await consultar();
      }
    } finally {
      enCurso.current = false;
      setOcupado(false);
    }
  }

  return {
    pedido,
    cargando,
    errorCarga,
    ocupado,
    error,
    enviado,
    cerrarError: () => setError(null),
    cerrarEnviado: () => setEnviado(null),
    recargar,
    cambiarCantidad: (itemId, cantidad) =>
      ejecutar(async () => {
        setEnviado(null);
        guardar(await api.cambiarCantidad(idRestaurante, itemId, cantidad));
      }),
    vaciar: () =>
      ejecutar(async () => {
        await api.vaciarPedido(idRestaurante);
        guardar(pedidoVacio(idRestaurante));
      }),
    enviar: () =>
      ejecutar(async () => {
        const resultado = await api.enviarPedido(idRestaurante);
        setEnviado(resultado);
        // El siguiente pedido parte vacío
        guardar(pedidoVacio(idRestaurante));
      }),
  };
}
