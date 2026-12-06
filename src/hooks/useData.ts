// Hook minimale per caricare dati e ricaricarli quando la schermata torna in primo piano
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * @param loader funzione che carica i dati
 * @param deps valori da cui dipende il caricamento (es. id squadra, filtro)
 */
export function useData<T>(loader: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loaderRef = useRef(loader);
  const key = JSON.stringify(deps);

  useEffect(() => {
    loaderRef.current = loader;
  });

  const load = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      try {
        setData(await loaderRef.current());
        setError(null);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    // ricrea la funzione (e quindi ricarica) quando cambiano le dipendenze
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return { data, loading, refreshing, error, reload: () => load(true) };
}

/** Lancia l'errore di una risposta Supabase, altrimenti restituisce i dati */
export function unwrap<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}
