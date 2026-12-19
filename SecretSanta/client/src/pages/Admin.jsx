import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useLiveData } from '../lib/hooks.js';
import { absoluteUrl, plural } from '../lib/format.js';
import { forgetLink, saveLink } from '../lib/storage.js';
import Countdown from '../components/Countdown.jsx';
import { CopyField, ErrorState, GroupFacts, Loading } from '../components/ui.jsx';

const GIFT_LABEL = { none: 'ещё выбирает', bought: 'подарок готов', delivered: 'подарок вручён' };

export default function Admin() {
  const { adminToken } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const isNew = params.get('new') === '1';
  const { data, error, slow, reload } = useLiveData(() => api.get(`/admin/${adminToken}`), { adminToken });
  const [pair, setPair] = useState({ a: '', b: '' });
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState(null);

  // Держим ссылку в «Моих группах» с актуальным названием.
  useEffect(() => {
    if (data) saveLink({ kind: 'admin', token: adminToken, groupId: data.group.id, name: data.group.name });
  }, [data?.group.name]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Loading slow={slow} />;

  const { group, participants, exclusions, progress } = data;
  const isOpen = group.status === 'open';
  const nameById = Object.fromEntries(participants.map((p) => [p.id, p.name]));
  const inviteUrl = absoluteUrl(`/g/${group.id}`);
  const adminUrl = absoluteUrl(`/admin/${adminToken}`);

  const run = async (key, fn) => {
    setBusy(key);
    setActionError(null);
    try {
      await fn();
      await reload();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(null);
    }
  };

  const addExclusion = (e) => {
    e.preventDefault();
    run('excl', async () => {
      await api.post(`/admin/${adminToken}/exclusions`, { aId: Number(pair.a), bId: Number(pair.b) });
      setPair({ a: '', b: '' });
    });
  };

  const doDraw = () => {
    if (!window.confirm(`Провести жеребьёвку для ${participants.length} участников? После неё состав не изменить.`)) return;
    run('draw', () => api.post(`/admin/${adminToken}/draw`));
  };

  const doReset = () => {
    if (!window.confirm('Сбросить жеребьёвку? Пары, переписка и статусы подарков удалятся.')) return;
    run('reset', () => api.post(`/admin/${adminToken}/reset`));
  };

  const removeParticipant = (p) => {
    if (!window.confirm(`Удалить участника «${p.name}» из группы?`)) return;
    run(`p${p.id}`, () => api.del(`/admin/${adminToken}/participants/${p.id}`));
  };

  const deleteGroup = () => {
    if (!window.confirm(`Удалить группу «${group.name}» навсегда? Это нельзя отменить.`)) return;
    run('delete', async () => {
      await api.del(`/admin/${adminToken}`);
      forgetLink('admin', adminToken);
      navigate('/');
    });
  };

  const pct = progress.total ? Math.round((progress.bought / progress.total) * 100) : 0;

  return (
    <div className="dashboard">
      <div className="dash-head">
        <span className={`tag ${isOpen ? '' : 'tag-pine'}`}>{isOpen ? 'Набор участников' : 'Жеребьёвка проведена'}</span>
        <h1 className="display display-sm">{group.name}</h1>
        <GroupFacts group={group} />
        {group.description && <p className="description">{group.description}</p>}
      </div>

      {isNew && (
        <div className="notice notice-wax">
          <strong>Сохраните ссылку на эту страницу.</strong> Это единственный способ управлять группой: регистрации
          нет, ссылка и есть ваш ключ. Мы также запомнили её в этом браузере.
        </div>
      )}

      <div className="dash-grid">
        <div className="dash-main">
          <section className="panel">
            <h2 className="h2">Приглашение</h2>
            <CopyField
              label="Ссылка для участников"
              value={inviteUrl}
              note={isOpen ? 'Отправьте её в общий чат.' : 'После жеребьёвки по ссылке видно только описание группы.'}
            />
            {isOpen && (
              <p className="field-note">
                Тоже участвуете? <Link to={`/g/${group.id}`}>Вступите по ссылке</Link> как все.
              </p>
            )}
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2 className="h2">Участники</h2>
              <span className="muted">{participants.length}</span>
            </div>
            {participants.length === 0 ? (
              <p className="empty">Пока никого. Отправьте ссылку-приглашение — участники появятся здесь сразу.</p>
            ) : (
              <ul className="people">
                {participants.map((p) => (
                  <li key={p.id}>
                    <span className="avatar" aria-hidden="true">
                      {p.name.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="people-main">
                      <span className="people-name">{p.name}</span>
                      <span className="people-meta">
                        {isOpen
                          ? p.hasWishlist
                            ? 'вишлист заполнен'
                            : 'без вишлиста'
                          : `${p.revealed ? 'узнал(а) подопечного' : 'ещё не посмотрел(а) подопечного'}, ${GIFT_LABEL[p.giftStatus]}`}
                      </span>
                    </div>
                    {isOpen && (
                      <button className="link-btn" disabled={busy === `p${p.id}`} onClick={() => removeParticipant(p)}>
                        Удалить
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {isOpen && participants.length >= 2 && (
            <section className="panel">
              <h2 className="h2">Исключения</h2>
              <p className="muted">
                Пары, которым нельзя выпасть друг другу: например, те, кто и так дарит друг другу подарки.
              </p>
              {exclusions.length > 0 && (
                <ul className="exclusions">
                  {exclusions.map((ex) => (
                    <li key={ex.id}>
                      <span>
                        {nameById[ex.aId]} <span className="cross">и</span> {nameById[ex.bId]}
                      </span>
                      <button
                        className="link-btn"
                        onClick={() => run(`e${ex.id}`, () => api.del(`/admin/${adminToken}/exclusions/${ex.id}`))}
                      >
                        Убрать
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <form className="excl-form" onSubmit={addExclusion}>
                <select aria-label="Первый участник" value={pair.a} onChange={(e) => setPair({ ...pair, a: e.target.value })} required>
                  <option value="">Участник</option>
                  {participants.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select aria-label="Второй участник" value={pair.b} onChange={(e) => setPair({ ...pair, b: e.target.value })} required>
                  <option value="">Участник</option>
                  {participants
                    .filter((p) => String(p.id) !== pair.a)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
                <button className="btn btn-secondary" disabled={busy === 'excl'}>
                  Добавить
                </button>
              </form>
            </section>
          )}
        </div>

        <aside className="dash-side">
          <section className="panel panel-accent">
            {isOpen ? (
              <>
                <h2 className="h2">Жеребьёвка</h2>
                <p>
                  {participants.length < 3
                    ? `Нужно минимум 3 участника, сейчас ${participants.length}.`
                    : 'Сервер распределит пары случайно, с учётом исключений. Вы не увидите, кто кому дарит.'}
                </p>
                <button
                  className="btn btn-wax btn-wide"
                  disabled={participants.length < 3 || busy === 'draw'}
                  onClick={doDraw}
                >
                  {busy === 'draw' ? 'Тянем жребий…' : 'Провести жеребьёвку'}
                </button>
              </>
            ) : (
              <>
                <h2 className="h2">Подарки</h2>
                <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                  <div className="progress-bar" style={{ width: `${pct}%` }} />
                </div>
                <p>
                  Готово {progress.bought} из {progress.total}
                  {progress.delivered > 0 &&
                    `, ${progress.delivered} ${plural(progress.delivered, 'вручён', 'вручено', 'вручено')}`}
                </p>
              </>
            )}
            {actionError && <p className="form-error">{actionError}</p>}
          </section>

          {group.exchangeDate && (
            <section className="panel">
              <h2 className="h3">До обмена</h2>
              <Countdown date={group.exchangeDate} />
            </section>
          )}

          <section className="panel">
            <h2 className="h3">Управление</h2>
            <CopyField label="Ваша ссылка организатора" value={adminUrl} note="Никому не отправляйте." />
            <div className="stack-actions">
              {!isOpen && (
                <button className="btn btn-secondary btn-wide" onClick={doReset} disabled={busy === 'reset'}>
                  Сбросить жеребьёвку
                </button>
              )}
              <button className="btn btn-danger btn-wide" onClick={deleteGroup} disabled={busy === 'delete'}>
                Удалить группу
              </button>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
