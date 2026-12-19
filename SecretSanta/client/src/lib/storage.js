/**
 * «Мои группы» — ссылки, сохранённые в этом браузере.
 * Регистрации нет: доступ к группе дают секретные ссылки,
 * а localStorage просто помогает их не потерять.
 */
const KEY = 'secret-santa:groups';

export function loadSaved() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveLink(entry) {
  try {
    const list = loadSaved().filter((e) => !(e.kind === entry.kind && e.token === entry.token));
    list.unshift({ ...entry, savedAt: Date.now() });
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 30)));
  } catch {
    /* хранилище недоступно — не страшно */
  }
}

export function forgetLink(kind, token) {
  try {
    const list = loadSaved().filter((e) => !(e.kind === kind && e.token === token));
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}
