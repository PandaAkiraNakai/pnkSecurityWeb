import { Enlace } from '../components/Enlace';
import { useTitulo } from '../router';
import { RUTA_INICIO } from '../rutas';

interface Props {
  titulo?: string;
  texto?: string;
}

export function NoEncontrado({
  titulo = 'Página no encontrada',
  texto = 'La dirección que buscas no existe o ya no está disponible.',
}: Props) {
  useTitulo('No encontrado');
  return (
    <section className="tarjeta no-encontrado">
      <h2>{titulo}</h2>
      <p>{texto}</p>
      <Enlace className="boton" href={RUTA_INICIO}>
        Ir a la página principal
      </Enlace>
    </section>
  );
}
