import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useLiveData } from '../lib/hooks.js';
import { plural } from '../lib/format.js';
import { loadSaved, saveLink } from '../lib/storage.js';
import { ErrorState, GroupFacts, Loading } from '../components/ui.jsx';

export default function Join() {
  const { groupId } = useParams();
  const navigate = useNavigate();
  const { data: group, error, slow, reload } = useLiveData(() => api.get(`/groups/${groupId}`));
  const [form, setForm] = useState({ name: '', wishlist: '', dislikes: '' });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState(null);

  const existing = loadSaved().find((s) => s.kind === 'member' && s.groupId === groupId);

  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!group) return <Loading slow={slow} />;

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      const { token } = await api.post(`/groups/${groupId}/join`, form);
      saveLink({ kind: 'member', token, groupId, name: group.name, me: form.name.trim() });
      navigate(`/p/${token}?new=1`);
    } catch (err) {
      setFormError(err.message);
      setBusy(false);
    }
  };

  const n = group.members.length;

  return (
    <div className="narrow">
      <p className="kicker">Вас пригласили в Тайного Санту</p>
      <h1 className="display display-sm">{group.name}</h1>
      <GroupFacts group={group} />
      {group.description && <p className="description">{group.description}</p>}

      {n > 0 && (
        <p className="members-line">
          {n} {plural(n, 'участник', 'участника', 'участников')}: {group.members.join(', ')}
        </p>
      )}

      {existing && (
        <div className="notice">
          Вы уже в этой группе как {existing.me}. <Link to={`/p/${existing.token}`}>Открыть мою страницу</Link>
        </div>
      )}

      {group.status !== 'open' ? (
        <div className="notice notice-wax">
          Жеребьёвка уже прошла, новых участников добавить нельзя. Если вы должны были участвовать, напишите
          организатору: он может сбросить жеребьёвку.
        </div>
      ) : (
        <section className="panel">
          <h2 className="h2">Вступить</h2>
          <form className="form" onSubmit={submit}>
            <label className="field">
              <span className="field-label">Ваше имя</span>
              <input required maxLength={40} value={form.name} onChange={set('name')} placeholder="Как вас знают в группе" />
            </label>
            <label className="field">
              <span className="field-label">Что хотелось бы получить</span>
              <textarea
                rows={4}
                maxLength={1000}
                value={form.wishlist}
                onChange={set('wishlist')}
                placeholder="Настолки, хороший чай, всё с котами. Размер одежды M."
              />
            </label>
            <label className="field">
              <span className="field-label">Что дарить не надо</span>
              <input
                maxLength={500}
                value={form.dislikes}
                onChange={set('dislikes')}
                placeholder="Сладкое, свечи, ещё одну кружку"
              />
            </label>
            {formError && <p className="form-error">{formError}</p>}
            <button className="btn btn-primary btn-wide" disabled={busy}>
              {busy ? 'Вступаем…' : 'Вступить в группу'}
            </button>
            <p className="field-note">Вишлист можно поменять позже — до самого дня обмена.</p>
          </form>
        </section>
      )}
    </div>
  );
}
