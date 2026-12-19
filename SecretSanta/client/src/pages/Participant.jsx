import { useCallback, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useLiveData } from '../lib/hooks.js';
import { absoluteUrl, plural } from '../lib/format.js';
import { saveLink } from '../lib/storage.js';
import Chat from '../components/Chat.jsx';
import Countdown from '../components/Countdown.jsx';
import { CopyField, ErrorState, GroupFacts, Loading } from '../components/ui.jsx';

const GIFT_OPTIONS = [
  ['none', 'Ещё выбираю'],
  ['bought', 'Подарок готов'],
  ['delivered', 'Вручён'],
];

const merge = (list, msg) => (list.some((m) => m.id === msg.id) ? list : [...list, msg]);

export default function Participant() {
  const { token } = useParams();
  const [params] = useSearchParams();
  const [threads, setThreads] = useState({ receiver: [], santa: [] });
  const [tab, setTab] = useState('receiver');
  const [unread, setUnread] = useState({ receiver: false, santa: false });
  const [revealedNow, setRevealedNow] = useState(false);

  const loadThreads = useCallback(async () => {
    try {
      const [receiver, santa] = await Promise.all([
        api.get(`/me/${token}/messages?thread=receiver`),
        api.get(`/me/${token}/messages?thread=santa`),
      ]);
      setThreads({ receiver, santa });
    } catch {
      /* чат ещё не открыт — не страшно */
    }
  }, [token]);

  const onEvent = useCallback(
    (type, evt) => {
      if (type === 'reconnect') return loadThreads();
      if (type === 'message') {
        setThreads((t) => ({ ...t, [evt.thread]: merge(t[evt.thread], evt.message) }));
        if (!evt.message.mine) setUnread((u) => ({ ...u, [evt.thread]: true }));
      }
      return undefined;
    },
    [loadThreads]
  );

  const { data, error, slow, reload } = useLiveData(() => api.get(`/me/${token}`), { token }, onEvent);
  const drawn = data?.group.status === 'drawn';

  useEffect(() => {
    if (drawn) loadThreads();
    else setThreads({ receiver: [], santa: [] });
  }, [drawn, loadThreads]);

  useEffect(() => {
    if (data) saveLink({ kind: 'member', token, groupId: data.group.id, name: data.group.name, me: data.me.name });
  }, [data?.group.name, data?.me.name]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setUnread((u) => ({ ...u, [tab]: false }));
  }, [tab, threads]);

  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Loading slow={slow} />;

  const { me, group, members, progress, receiver } = data;
  const revealed = me.revealed || revealedNow;

  const reveal = () => {
    setRevealedNow(true);
    api.patch(`/me/${token}`, { revealed: true }).catch(() => {});
  };

  const setGift = async (giftStatus) => {
    try {
      await api.patch(`/me/${token}`, { giftStatus });
    } finally {
      reload();
    }
  };

  return (
    <div className="dashboard">
      <div className="dash-head">
        <span className={`tag ${drawn ? 'tag-pine' : ''}`}>{drawn ? 'Жеребьёвка проведена' : 'Ждём жеребьёвку'}</span>
        <h1 className="display display-sm">{group.name}</h1>
        <GroupFacts group={group} />
        {group.description && <p className="description">{group.description}</p>}
      </div>

      {params.get('new') === '1' && !drawn && (
        <div className="notice notice-wax">
          <strong>Вы в группе, {me.name}!</strong> Сохраните адрес этой страницы — это ваш личный вход. По нему вы
          узнаете подопечного после жеребьёвки.
        </div>
      )}

      <div className="dash-grid">
        <div className="dash-main">
          {!drawn && (
            <section className="panel waiting">
              <h2 className="h2">Ждём жеребьёвку</h2>
              <p>
                Когда организатор проведёт жеребьёвку, здесь появится имя вашего подопечного. Страница
                обновится сама.
              </p>
              <p className="members-line">
                {members.length} {plural(members.length, 'участник', 'участника', 'участников')}: {members.join(', ')}
              </p>
            </section>
          )}

          {drawn && receiver && !revealed && (
            <section className="panel panel-accent reveal">
              <h2 className="h2">Жеребьёвка прошла</h2>
              <p className="muted">Убедитесь, что никто не смотрит в ваш экран, и откройте имя подопечного.</p>
              <button className="btn btn-wax" onClick={reveal}>
                Узнать, кому я дарю
              </button>
            </section>
          )}

          {drawn && receiver && revealed && (
            <section className="panel">
              <p className="muted">Ваш подопечный</p>
              <p className="receiver-name">{receiver.name}</p>
              <h2 className="h3">Хочет получить</h2>
              <p className="prewrap">{receiver.wishlist || 'Вишлист пока пуст. Спросите в анонимном чате ниже.'}</p>
              {receiver.dislikes && (
                <>
                  <h2 className="h3">Лучше не дарить</h2>
                  <p className="prewrap">{receiver.dislikes}</p>
                </>
              )}
              <h2 className="h3">Ваш подарок</h2>
              <div className="segmented" role="radiogroup" aria-label="Статус подарка">
                {GIFT_OPTIONS.map(([value, label]) => (
                  <button
                    key={value}
                    role="radio"
                    aria-checked={me.giftStatus === value}
                    className={me.giftStatus === value ? 'is-active' : ''}
                    onClick={() => setGift(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </section>
          )}

          {drawn && revealed && (
            <section className="panel">
              <h2 className="h2">Анонимный чат</h2>
              <div className="tabs" role="tablist">
                <button role="tab" aria-selected={tab === 'receiver'} onClick={() => setTab('receiver')}>
                  Подопечному
                  {unread.receiver && <span className="dot" aria-label="новое сообщение" />}
                </button>
                <button role="tab" aria-selected={tab === 'santa'} onClick={() => setTab('santa')}>
                  Моему Санте
                  {unread.santa && <span className="dot" aria-label="новое сообщение" />}
                </button>
              </div>
              <p className="muted chat-hint">
                {tab === 'receiver'
                  ? 'Сообщения уходят подопечному от имени Тайного Санты. Ваше имя он не увидит.'
                  : 'Здесь вам пишет ваш Тайный Санта. Вы не знаете, кто это, и он не узнает, если вы не скажете.'}
              </p>
              <Chat
                key={tab}
                token={token}
                thread={tab}
                messages={threads[tab]}
                otherLabel={tab === 'receiver' ? receiver?.name : 'Тайный Санта'}
                emptyText={
                  tab === 'receiver'
                    ? 'Спросите про размер, любимый цвет или аллергии.'
                    : 'Пока тихо. Ваш Санта может написать в любой момент.'
                }
                onSent={(msg) => setThreads((t) => ({ ...t, [tab]: merge(t[tab], msg) }))}
              />
            </section>
          )}

          <WishlistEditor token={token} me={me} onSaved={reload} />
        </div>

        <aside className="dash-side">
          {group.exchangeDate && (
            <section className="panel">
              <h2 className="h3">До обмена</h2>
              <Countdown date={group.exchangeDate} />
            </section>
          )}
          {drawn && (
            <section className="panel">
              <h2 className="h3">Подарки группы</h2>
              <div className="progress" role="progressbar" aria-valuenow={progress.bought} aria-valuemax={progress.total}>
                <div
                  className="progress-bar"
                  style={{ width: `${progress.total ? (progress.bought / progress.total) * 100 : 0}%` }}
                />
              </div>
              <p className="muted">
                Готово {progress.bought} из {progress.total}
              </p>
            </section>
          )}
          <section className="panel">
            <CopyField
              label="Ваша личная ссылка"
              value={absoluteUrl(`/p/${token}`)}
              note="Откройте её на другом устройстве, чтобы войти. Никому не пересылайте."
            />
          </section>
        </aside>
      </div>
    </div>
  );
}

function WishlistEditor({ token, me, onSaved }) {
  const [wishlist, setWishlist] = useState(me.wishlist);
  const [dislikes, setDislikes] = useState(me.dislikes);
  const [state, setState] = useState('idle');

  useEffect(() => {
    setWishlist(me.wishlist);
    setDislikes(me.dislikes);
  }, [me.wishlist, me.dislikes]);

  const dirty = wishlist !== me.wishlist || dislikes !== me.dislikes;

  const save = async (e) => {
    e.preventDefault();
    setState('saving');
    try {
      await api.patch(`/me/${token}`, { wishlist, dislikes });
      setState('saved');
      onSaved();
    } catch {
      setState('error');
    }
  };

  return (
    <section className="panel">
      <h2 className="h2">Мой вишлист</h2>
      <form className="form" onSubmit={save}>
        <label className="field">
          <span className="field-label">Что хотелось бы получить</span>
          <textarea
            rows={4}
            maxLength={1000}
            value={wishlist}
            onChange={(e) => {
              setWishlist(e.target.value);
              setState('idle');
            }}
          />
        </label>
        <label className="field">
          <span className="field-label">Что дарить не надо</span>
          <input
            maxLength={500}
            value={dislikes}
            onChange={(e) => {
              setDislikes(e.target.value);
              setState('idle');
            }}
          />
        </label>
        <div className="row">
          <button className="btn btn-secondary" disabled={!dirty || state === 'saving'}>
            {state === 'saving' ? 'Сохраняем…' : 'Сохранить вишлист'}
          </button>
          {state === 'saved' && !dirty && <span className="ok">Вишлист сохранён</span>}
          {state === 'error' && <span className="form-error">Не сохранилось, попробуйте ещё раз</span>}
        </div>
      </form>
    </section>
  );
}
