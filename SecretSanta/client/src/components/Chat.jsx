import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { formatTime } from '../lib/format.js';

/** Анонимный чат. Сообщения приходят по WebSocket через родителя. */
export default function Chat({ token, thread, messages, onSent, emptyText, otherLabel }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const listRef = useRef(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, thread]);

  const send = async (e) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      const saved = await api.post(`/me/${token}/messages`, { thread, body });
      onSent(saved);
      setText('');
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) send(e);
  };

  return (
    <div className="chat">
      <div className="chat-list" ref={listRef}>
        {messages.length === 0 ? (
          <p className="chat-empty">{emptyText}</p>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={`bubble ${m.mine ? 'bubble-mine' : 'bubble-other'}`}>
              {!m.mine && <span className="bubble-author">{otherLabel}</span>}
              <span className="bubble-text">{m.body}</span>
              <time className="bubble-time">{formatTime(m.createdAt)}</time>
            </div>
          ))
        )}
      </div>
      <form className="chat-form" onSubmit={send}>
        <label className="sr-only" htmlFor={`chat-${thread}`}>
          Сообщение
        </label>
        <textarea
          id={`chat-${thread}`}
          rows={1}
          maxLength={1000}
          value={text}
          placeholder="Написать сообщение"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <button className="btn btn-primary" disabled={!text.trim() || sending}>
          Отправить
        </button>
      </form>
      {error && <p className="form-error">{error}</p>}
    </div>
  );
}
