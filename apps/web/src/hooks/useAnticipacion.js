import { useEffect, useState } from 'react';
import { supabase } from '@parkings/supabase-db';
import { api } from '../lib/api';
import { diasDeAnticipacion } from '../lib/planes';

/** Con cuántos días de anticipación puede reservar la persona, según su plan. */
export function useAnticipacion() {
  const [dias, setDias] = useState(diasDeAnticipacion());
  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      const res = data.session && (await api.premium.estado());
      if (res?.success) setDias(diasDeAnticipacion(res.data?.plan));
    });
  }, []);
  return dias;
}
