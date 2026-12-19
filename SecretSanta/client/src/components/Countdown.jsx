import { useEffect, useState } from 'react';
import { plural } from '../lib/format.js';

/** Таймер до дня обмена подарками. */
export default function Countdown({ date }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  if (!date) return null;
  const [y, m, d] = date.split('-').map(Number);
  const diff = new Date(y, m - 1, d).getTime() - now;

  if (diff <= 0) {
    return (
      <div className="countdown is-today">
        <span className="countdown-big">Сегодня</span>
        <span className="countdown-label">день обмена подарками</span>
      </div>
    );
  }

  const days = Math.floor(diff / 86_400_000);
  const hours = Math.floor((diff % 86_400_000) / 3_600_000);
  const minutes = Math.floor((diff % 3_600_000) / 60_000);

  const units = [
    [days, plural(days, 'день', 'дня', 'дней')],
    [hours, plural(hours, 'час', 'часа', 'часов')],
    [minutes, plural(minutes, 'минута', 'минуты', 'минут')],
  ];

  return (
    <div className="countdown" aria-label="До обмена подарками">
      {units.map(([value, label]) => (
        <div key={label} className="countdown-unit">
          <span className="countdown-big">{value}</span>
          <span className="countdown-label">{label}</span>
        </div>
      ))}
    </div>
  );
}
