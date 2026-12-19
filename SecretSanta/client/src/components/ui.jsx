import { Link } from 'react-router-dom';
import { useCopy } from '../lib/hooks.js';

export function CopyField({ label, value, note }) {
  const [copied, copy] = useCopy();
  return (
    <div className="copy-field">
      <span className="field-label">{label}</span>
      <div className="copy-row">
        <input readOnly value={value} onFocus={(e) => e.target.select()} aria-label={label} />
        <button type="button" className="btn btn-secondary" onClick={() => copy(value)}>
          {copied ? 'Скопировано' : 'Копировать'}
        </button>
      </div>
      {note && <p className="field-note">{note}</p>}
    </div>
  );
}

export function Loading({ slow }) {
  return (
    <div className="state">
      <p>{slow ? 'Сервер просыпается после сна — это займёт до минуты.' : 'Загружаем…'}</p>
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  const notFound = error?.status === 404;
  return (
    <div className="state">
      <h1 className="h2">{notFound ? 'Ссылка не работает' : 'Не удалось загрузить'}</h1>
      <p>{notFound ? 'Возможно, группу удалили или в ссылке опечатка. Попросите организатора прислать её ещё раз.' : error.message}</p>
      <div className="row">
        {!notFound && onRetry && (
          <button className="btn btn-primary" onClick={onRetry}>
            Попробовать снова
          </button>
        )}
        <Link className="btn btn-secondary" to="/">
          На главную
        </Link>
      </div>
    </div>
  );
}

export function GroupFacts({ group }) {
  const facts = [];
  if (group.budget != null) facts.push(['Бюджет', `до ${group.budget.toLocaleString('ru-RU')} ₽`]);
  if (group.exchangeDate) {
    const [y, m, d] = group.exchangeDate.split('-').map(Number);
    facts.push(['Обмен', new Date(y, m - 1, d).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })]);
  }
  if (!facts.length) return null;
  return (
    <dl className="facts">
      {facts.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
