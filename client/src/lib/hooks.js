import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

/**
 * Загружает данные и перезагружает их, когда сервер присылает «refresh»
 * по WebSocket. Пока сервер «просыпается» (бесплатный хостинг засыпает),
 * показываем отдельное сообщение.
 */
export function useLiveData(load, socketAuth, onEvent) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [slow, setSlow] = useState(false);
  const loadRef = useRef(load);
  loadRef.current = load;
  const eventRef = useRef(onEvent);
  eventRef.current = onEvent;

  const reload = useCallback(async () => {
    try {
      const d = await loadRef.current();
      setData(d);
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 3000);
    reload().finally(() => {
      clearTimeout(t);
      setSlow(false);
    });
    return () => clearTimeout(t);
  }, [reload]);

  const authKey = JSON.stringify(socketAuth);
  useEffect(() => {
    if (!socketAuth) return undefined;
    const socket = io({ auth: socketAuth });
    socket.on('refresh', reload);
    socket.on('message', (evt) => eventRef.current?.('message', evt));
    // После переподключения подтягиваем всё, что могли пропустить.
    socket.io.on('reconnect', () => {
      reload();
      eventRef.current?.('reconnect');
    });
    return () => socket.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authKey, reload]);

  return { data, error, slow, reload };
}

export function useCopy() {
  const [copied, setCopied] = useState(false);
  const copy = useCallback(async (text) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }, []);
  return [copied, copy];
}
