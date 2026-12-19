import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { forgetLink, loadSaved, saveLink } from '../lib/storage.js';

const STEPS = [
  ['Создайте группу', 'Название, бюджет и дата обмена — минута на всё.'],
  ['Позовите своих', 'Отправьте ссылку в общий чат. Каждый впишет имя и вишлист.'],
  ['Проведите жеребьёвку', 'Сервер распределит пары. Кто кому дарит, не узнает даже организатор.'],
  ['Дарите', 'Узнайте имя подопечного и спросите его о размере в анонимном чате.'],
];

function nextNewYear() {
  const now = new Date();
  const afterDate = now.getMonth() === 11 && now.getDate() > 28;
  return `${now.getFullYear() + (afterDate ? 1 : 0)}-12-28`;
}

export default function Home() {
  const navigate = useNavigate();
  const [saved, setSaved] = useState(loadSaved);
  const [form, setForm] = useState({ name: '', budget: '', exchangeDate: nextNewYear(), description: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.post('/groups', {
        name: form.name,
        description: form.description,
        budget: form.budget === '' ? null : Number(form.budget),
        exchangeDate: form.exchangeDate || null,
      });
      saveLink({ kind: 'admin', token: res.adminToken, groupId: res.id, name: form.name.trim() });
      navigate(`/admin/${res.adminToken}?new=1`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const forget = (entry) => {
    forgetLink(entry.kind, entry.token);
    setSaved(loadSaved());
  };

  return (
    <div className="home">
      <section className="hero">
        <h1 className="display">Тайный Санта для своих</h1>
        <p className="lead">
          Соберите друзей, коллег или одногруппников по одной ссылке. Сайт сам проведёт жеребьёвку, а&nbsp;вопросы
          о&nbsp;подарке можно задать анонимно.
        </p>
        <ol className="steps">
          {STEPS.map(([title, text], i) => (
            <li key={title}>
              <span className="step-num">{i + 1}</span>
              <div>
                <strong>{title}</strong>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="panel create" aria-labelledby="create-title">
        <h2 id="create-title" className="h2">
          Новая группа
        </h2>
        <form onSubmit={submit} className="form">
          <label className="field">
            <span className="field-label">Название</span>
            <input required maxLength={80} value={form.name} onChange={set('name')} placeholder="Новый год в 305-й группе" />
          </label>
          <div className="field-pair">
            <label className="field">
              <span className="field-label">Бюджет, ₽</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={1000000}
                value={form.budget}
                onChange={set('budget')}
                placeholder="1500"
              />
            </label>
            <label className="field">
              <span className="field-label">День обмена</span>
              <input type="date" value={form.exchangeDate} onChange={set('exchangeDate')} />
            </label>
          </div>
          <label className="field">
            <span className="field-label">Правила и детали</span>
            <textarea
              rows={3}
              maxLength={500}
              value={form.description}
              onChange={set('description')}
              placeholder="Обмениваемся 28-го после пары. Подарок упаковать и подписать именем получателя."
            />
          </label>
          {error && <p className="form-error">{error}</p>}
          <button className="btn btn-primary btn-wide" disabled={busy}>
            {busy ? 'Создаём…' : 'Создать группу'}
          </button>
        </form>
      </section>

      {saved.length > 0 && (
        <section className="saved" aria-labelledby="saved-title">
          <h2 id="saved-title" className="h3">
            Ваши группы в этом браузере
          </h2>
          <ul className="saved-list">
            {saved.map((s) => (
              <li key={`${s.kind}-${s.token}`}>
                <Link to={s.kind === 'admin' ? `/admin/${s.token}` : `/p/${s.token}`}>
                  <span className="saved-name">{s.name || 'Без названия'}</span>
                  <span className={`tag ${s.kind === 'admin' ? 'tag-wax' : ''}`}>
                    {s.kind === 'admin' ? 'организатор' : `участник${s.me ? `: ${s.me}` : ''}`}
                  </span>
                </Link>
                <button className="link-btn" onClick={() => forget(s)} aria-label={`Убрать «${s.name}» из списка`}>
                  Убрать
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
