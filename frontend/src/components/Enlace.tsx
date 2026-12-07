import { navegar } from '../router';
import { esRutaInterna } from '../rutas';

type Props = React.ComponentProps<'a'> & { href: string };

// Enlace interno: cambia de página sin recargar. Con Ctrl, Cmd, Shift o la rueda del mouse
// el navegador actúa como siempre (abrir en otra pestaña o ventana).
export function Enlace({ href, onClick, target, children, ...resto }: Props) {
  function alHacerClic(e: React.MouseEvent<HTMLAnchorElement>) {
    onClick?.(e);
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if ((target && target !== '_self') || !esRutaInterna(href)) return;
    e.preventDefault();
    navegar(href);
  }

  return (
    <a href={href} target={target} onClick={alHacerClic} {...resto}>
      {children}
    </a>
  );
}
