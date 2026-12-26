import { useCallback, useEffect, useState } from 'react';
import { api, mensajeDeError } from '../lib/api';

/** Favoritos de la persona. `alternar` devuelve el mensaje de error, o null si quedó hecho. */
export function useFavoritos(usuario) {
  const [ids, setIds] = useState(() => new Set());
  const usuarioId = usuario?.id;

  useEffect(() => {
    if (!usuarioId) return;
    void api.favoritos.listar().then((res) => {
      if (res.success) setIds(new Set(res.data.map((f) => f.estacionamiento_id)));
    });
  }, [usuarioId]);

  const alternar = useCallback(
    async (id) => {
      const estaba = ids.has(id);
      const marcar = (si) =>
        setIds((previos) => {
          const nuevos = new Set(previos);
          if (si) nuevos.add(id);
          else nuevos.delete(id);
          return nuevos;
        });
      marcar(!estaba);
      const res = estaba ? await api.favoritos.quitar(id) : await api.favoritos.agregar(id);
      if (res.success) return null;
      marcar(estaba);
      return mensajeDeError(res, 'No pudimos guardar el favorito. Inténtalo de nuevo.');
    },
    [ids],
  );

  return { ids, alternar };
}
