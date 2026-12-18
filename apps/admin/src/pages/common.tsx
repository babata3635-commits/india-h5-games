import { useCallback, useEffect, useState } from 'react';
import { api, type Conn } from '../api';

export interface PageProps {
  conn: Conn;
}

/** 加载一个 GET 接口；返回数据、错误、重新加载函数。 */
export function useLoad<T>(conn: Conn, path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const reload = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    setError('');
    try {
      setData(await api<T>(conn, 'GET', path));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [conn, path]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, error, loading, reload };
}

export function Status({ error, loading }: { error: string; loading: boolean }) {
  if (error) return <p className="error">{error}</p>;
  if (loading) return <p className="muted">加载中…</p>;
  return null;
}
