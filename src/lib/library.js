// Biblioteca local do leitor: o arquivo do quadrinho (CBZ/ZIP/PDF/imagens)
// fica guardado no navegador do próprio usuário (IndexedDB), ligado ao
// quadrinho do catálogo. Nada é enviado para servidor nenhum — na próxima
// vez que ele clicar em "Ler aqui", abre direto no visualizador.

const DB_NAME = 'comicindex-library';
const STORE = 'files';

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE, { keyPath: 'comicId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore(mode, run) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const request = run(tx.objectStore(STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
  });
}

export function saveComicFile(comicId, file) {
  return withStore('readwrite', (store) => store.put({
    comicId,
    name: file.name,
    type: file.type,
    blob: file,
    savedAt: Date.now(),
  }));
}

export function loadComicFile(comicId) {
  return withStore('readonly', (store) => store.get(comicId)).catch(() => null);
}

export function removeComicFile(comicId) {
  return withStore('readwrite', (store) => store.delete(comicId));
}

export async function listSavedComicIds() {
  try {
    const keys = await withStore('readonly', (store) => store.getAllKeys());
    return new Set(keys || []);
  } catch {
    return new Set();
  }
}

// Minha lista + progresso de leitura (localStorage)
const LIST_KEY = 'comicindex:mylist';
const PROGRESS_KEY = 'comicindex:progress';

export function loadMyList() {
  try { return new Set(JSON.parse(localStorage.getItem(LIST_KEY) || '[]')); } catch { return new Set(); }
}

export function saveMyList(set) {
  localStorage.setItem(LIST_KEY, JSON.stringify([...set]));
}

export function loadAllProgress() {
  try {
    const all = JSON.parse(localStorage.getItem(PROGRESS_KEY) || '{}');
    return Object.entries(all).map(([id, value]) => (
      typeof value === 'number' ? { id, page: value, at: 0 } : { id, page: value?.page || 0, at: value?.at || 0 }
    ));
  } catch { return []; }
}

export function loadProgress(comicId) {
  return loadAllProgress().find((entry) => entry.id === comicId)?.page || 0;
}

export function saveProgress(comicId, page, total = 0) {
  try {
    const all = JSON.parse(localStorage.getItem(PROGRESS_KEY) || '{}');
    all[comicId] = { page, at: Date.now() };
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(all));
  } catch { /* sem espaço, ignora */ }
}
