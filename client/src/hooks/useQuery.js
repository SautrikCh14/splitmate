import { useCallback, useEffect, useState } from 'react';

export function useQuery(fetcher) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ fetcher: null, attempt: -1, data: null, error: null });

  useEffect(() => {
    let cancelled = false;

    fetcher()
      .then((data) => {
        if (!cancelled) setResult({ fetcher, attempt, data, error: null });
      })
      .catch((error) => {
        if (!cancelled) setResult({ fetcher, attempt, data: null, error });
      });

    return () => {
      cancelled = true;
    };
  }, [fetcher, attempt]);

  const reload = useCallback(() => setAttempt((count) => count + 1), []);
  const current = result.fetcher === fetcher && result.attempt === attempt;

  return {
    data: current ? result.data : null,
    error: current ? result.error : null,
    loading: !current,
    previousData: result.data,
    reload,
  };
}