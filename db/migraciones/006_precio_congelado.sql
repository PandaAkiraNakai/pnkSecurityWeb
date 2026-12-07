-- 006 · Precio y nombre congelados en el pedido enviado
-- Con la 005, un pedido enviado mostraba el precio que el plato tiene hoy en la carta: si el local
-- lo cambiaba, también cambiaba lo que el cliente ya había pedido. Ahora cada plato guarda el nombre
-- y el precio del momento del envío. Mientras el pedido está abierto ambos quedan vacíos (se leen de
-- items); al enviarlo la API los copia desde items en la misma transacción.

ALTER TABLE pedido_items
  ADD COLUMN nombre varchar(100),
  ADD COLUMN precio integer,
  ADD CONSTRAINT pedido_items_precio_valido CHECK (precio >= 0),
  -- Se congelan juntos: o están los dos o ninguno
  ADD CONSTRAINT pedido_items_congelado_completo CHECK ((nombre IS NULL) = (precio IS NULL));

-- Pedidos que se enviaron antes de esta migración: se congelan con el valor actual de la carta. El
-- trigger de la 005 impide tocarlos, así que se desactiva solo para este UPDATE (misma transacción).
ALTER TABLE pedido_items DISABLE TRIGGER pedido_items_solo_abierto;
UPDATE pedido_items pi SET nombre = i.nombre, precio = i.precio
FROM items i, pedidos p
WHERE i.id = pi.item_id AND p.id = pi.pedido_id AND p.estado = 'enviado';
ALTER TABLE pedido_items ENABLE TRIGGER pedido_items_solo_abierto;

-- La base rechaza enviar un pedido vacío o con platos sin congelar, aunque la API tuviera un error
CREATE FUNCTION pedidos_envio_congelado() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.pedido_items WHERE pedido_id = NEW.id) THEN
    RAISE EXCEPTION 'El pedido % no tiene platos', NEW.id;
  END IF;
  IF EXISTS (SELECT 1 FROM public.pedido_items WHERE pedido_id = NEW.id AND precio IS NULL) THEN
    RAISE EXCEPTION 'El pedido % tiene platos sin precio congelado', NEW.id;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER pedidos_envio_congelado BEFORE UPDATE ON pedidos
  FOR EACH ROW WHEN (OLD.estado = 'abierto' AND NEW.estado = 'enviado')
  EXECUTE FUNCTION pedidos_envio_congelado();

-- Permisos mínimos: al editar un plato del pedido la cuenta de aplicación ya podía cambiar la
-- cantidad; para congelar necesita además estas dos columnas (el trigger de la 005 lo limita a
-- pedidos abiertos).
GRANT UPDATE (nombre, precio) ON pedido_items TO pnk_app;
