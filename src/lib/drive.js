import { gunzipSync, strFromU8 } from 'fflate';
// Modo nuvem: os arquivos ficam no Google Drive do próprio usuário.
// O ComicIndex guarda só o ID de cada arquivo ligado a um episódio
// (localStorage) e, na hora de ler, baixa o episódio direto da conta dele
// com o login dele (OAuth, escopo somente leitura). Nada fica guardado no
// aparelho além da página exibida na memória.
//
// Pra funcionar, o usuário cria uma credencial OAuth gratuita no Google
// Cloud dele (Client ID para aplicativo da Web, com a origem do site
// autorizada) e cola o Client ID uma vez no painel "Minha nuvem".

const CLIENT_ID_KEY = 'comicindex:drive-client-id';
const LINKS_KEY = 'comicindex:drive-files';
const TOKEN_KEY = 'comicindex:drive-token';

// Client ID do projeto Google Cloud do Victor. Client ID OAuth de app da
// Web é identificador público (não é segredo) — pode ficar no código pra
// ele não precisar colar em cada navegador. Se ele colar outro no painel,
// o dele tem prioridade.
const DEFAULT_CLIENT_ID = '117274785661-li9c4sv6b6ad8ags0oqrvjlq1jeq2id8.apps.googleusercontent.com';

export function getDriveClientId() {
  return localStorage.getItem(CLIENT_ID_KEY) || DEFAULT_CLIENT_ID;
}

export function setDriveClientId(value) {
  if (value) localStorage.setItem(CLIENT_ID_KEY, value.trim());
  else localStorage.removeItem(CLIENT_ID_KEY);
}

export function loadDriveLinks() {
  try { return JSON.parse(localStorage.getItem(LINKS_KEY) || '{}'); } catch { return {}; }
}

export function saveDriveLinks(map) {
  localStorage.setItem(LINKS_KEY, JSON.stringify(map));
}

export function getDriveToken() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null');
    if (saved && saved.expiresAt > Date.now() + 30000) return saved.token;
  } catch { /* ignora */ }
  return '';
}

function loadGis() {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) { resolve(); return; }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Não consegui carregar o login do Google.'));
    document.head.appendChild(script);
  });
}

export async function connectDrive() {
  const clientId = getDriveClientId();
  if (!clientId) throw new Error('Falta colar o Client ID do teu Google Cloud no painel "Minha nuvem".');
  await loadGis();
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/drive.readonly',
      callback: (response) => {
        if (response.error) { reject(new Error(`Login do Google recusado: ${response.error}`)); return; }
        sessionStorage.setItem(TOKEN_KEY, JSON.stringify({
          token: response.access_token,
          expiresAt: Date.now() + (Number(response.expires_in || 3600) * 1000),
        }));
        resolve(response.access_token);
      },
      error_callback: (err) => reject(new Error(err?.message || 'Login do Google cancelado.')),
    });
    client.requestAccessToken({ prompt: getDriveToken() ? '' : 'consent' });
  });
}

async function driveFetch(path) {
  const token = getDriveToken() || await connectDrive();
  const res = await fetch(`https://www.googleapis.com/drive/v3/${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Google Drive respondeu ${res.status}. Tenta conectar de novo.`);
  return res;
}

// Procura no Drive do usuário arquivos de quadrinho cujo nome contenha
// todas as palavras passadas (ex.: título da série).
export async function searchDriveComics(words) {
  const clean = words.map((w) => w.replace(/'/g, '')).filter(Boolean);
  if (!clean.length) return [];
  const nameClauses = clean.map((w) => `name contains '${w}'`).join(' and ');
  const q = `trashed = false and (${nameClauses}) and (name contains '.cbz' or name contains '.cbr' or name contains '.zip' or name contains '.pdf')`;
  const params = new URLSearchParams({
    q,
    fields: 'files(id,name,mimeType,size)',
    pageSize: '100',
    orderBy: 'name',
  });
  const res = await driveFetch(`files?${params}`);
  const data = await res.json();
  return data.files || [];
}

export async function downloadDriveFile(file) {
  // Pasta pública ("qualquer pessoa com o link"): baixa sem login, pela
  // ponte do próprio site. Com login ativo, usa a API do Drive direto.
  if (!getDriveToken()) {
    const res = await fetch(`/api/drive-file?id=${encodeURIComponent(file.id)}`, { cache: 'no-store' });
    if (res.ok) {
      const blob = await res.blob();
      return new File([blob], file.name || 'quadrinho.cbz', { type: blob.type || '' });
    }
  }
  const res = await driveFetch(`files/${encodeURIComponent(file.id)}?alt=media`);
  const blob = await res.blob();
  return new File([blob], file.name || 'quadrinho.cbz', { type: blob.type || '' });
}

// Vínculo padrão embutido no site pelo admin: quem abre já vê tags e lê
// sem logar nem importar nada. Só aplica se este navegador ainda não tem
// vínculo próprio.
export async function loadDefaultLink() {
  try {
    if (Object.keys(loadDriveLinks()).length) return null;
    const parts = await Promise.all([1, 2, 3, 4].map(async (i) => {
      const res = await fetch(`/vinculo-${i}.b64`, { cache: 'no-store' });
      if (!res.ok) return ''; const text = (await res.text()).trim(); return /^[A-Za-z0-9+/=]+$/.test(text) ? text : '';
    }));
    if (parts.some((part) => !part)) return null;
    const bytes = Uint8Array.from(atob(filled.join('')), (c) => c.charCodeAt(0));
    let text;
    try {
      text = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    } catch {
      // WebView antigo do APK não tem DecompressionStream: infla na mão.
      text = strFromU8(gunzipSync(bytes));
    }
    const payload = JSON.parse(text);
    if (payload.app !== 'comicindex' || !payload.links || !Object.keys(payload.links).length) return null;
    saveDriveLinks(payload.links);
    const ids = new Set(payload.cloudIds || []);
    saveCloudComicIds(ids);
    localStorage.setItem('comicindex:cloud-synced', '1');
    return ids;
  } catch { return null; }
}

const FOLDER_KEY = 'comicindex:drive-folder';
const CLOUD_COMICS_KEY = 'comicindex:cloud-comics';

export function parseDriveFolderId(input = '') {
  const match = /folders\/([A-Za-z0-9_-]+)/.exec(input) || /[?&]id=([A-Za-z0-9_-]+)/.exec(input);
  if (match) return match[1];
  return /^[A-Za-z0-9_-]{10,}$/.test(input.trim()) ? input.trim() : '';
}

export function getDriveFolder() {
  return localStorage.getItem(FOLDER_KEY) || '';
}

export function setDriveFolder(value) {
  if (value) localStorage.setItem(FOLDER_KEY, value);
  else localStorage.removeItem(FOLDER_KEY);
}

export function loadCloudComicIds() {
  try { return new Set(JSON.parse(localStorage.getItem(CLOUD_COMICS_KEY) || '[]')); } catch { return new Set(); }
}

export function saveCloudComicIds(set) {
  localStorage.setItem(CLOUD_COMICS_KEY, JSON.stringify([...set]));
}

// Lista recursivamente os arquivos de quadrinho de uma pasta do Drive do
// usuário (inclui subpastas e atalhos do Drive, que é como muita coleção
// fica organizada), com paginação e o caminho completo de cada arquivo —
// o nome da pasta ajuda a casar arquivos chamados só "001.cbz".
export async function listDriveFolderComics(folderId, { depth = 0, prefix = '', onProgress } = {}) {
  const files = [];
  const subfolders = [];
  let pageToken = '';
  do {
    const params = new URLSearchParams({
      q: `'${folderId}' in parents and trashed = false`,
      fields: 'nextPageToken,files(id,name,mimeType,size,shortcutDetails)',
      pageSize: '1000',
      orderBy: 'name',
    });
    if (pageToken) params.set('pageToken', pageToken);
    // eslint-disable-next-line no-await-in-loop
    const res = await driveFetch(`files?${params}`);
    // eslint-disable-next-line no-await-in-loop
    const data = await res.json();
    for (const file of data.files || []) {
      const isShortcut = file.mimeType === 'application/vnd.google-apps.shortcut';
      const targetMime = file.shortcutDetails?.targetMimeType || '';
      if (file.mimeType === 'application/vnd.google-apps.folder'
        || (isShortcut && targetMime === 'application/vnd.google-apps.folder')) {
        if (depth < 8) {
          subfolders.push({
            id: isShortcut ? file.shortcutDetails.targetId : file.id,
            prefix: `${prefix}${file.name}/`,
          });
        }
      } else if (/\.(cbz|zip|pdf|cbr)$/i.test(file.name)) {
        files.push({
          id: isShortcut && file.shortcutDetails?.targetId ? file.shortcutDetails.targetId : file.id,
          name: file.name,
          path: `${prefix}${file.name}`,
          size: file.size,
        });
      }
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken);
  onProgress?.(files.length);
  const nested = await Promise.all(subfolders.map((sub) => listDriveFolderComics(sub.id, {
    depth: depth + 1, prefix: sub.prefix, onProgress,
  })));
  return files.concat(...nested);
}

// Coleção do admin gerada da árvore de pastas do Drive: cada pasta de
// série vira um card próprio, mesmo sem entrada no Timeline.
export async function loadCollection() {
  try {
    const parts = await Promise.all([1, 2, 3, 4, 5, 6].map(async (i) => {
      const res = await fetch(`/colecao-${i}.b64`, { cache: 'no-store' });
      if (!res.ok) return ''; const text = (await res.text()).trim(); return /^[A-Za-z0-9+/=]+$/.test(text) ? text : '';
    }));
    const filled = parts.filter(Boolean);
    if (!filled.length) return [];
    const bytes = Uint8Array.from(atob(filled.join('')), (c) => c.charCodeAt(0));
    let text;
    try {
      text = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    } catch {
      // WebView antigo do APK não tem DecompressionStream: infla na mão.
      text = strFromU8(gunzipSync(bytes));
    }
    return JSON.parse(text).entries || [];
  } catch { return []; }
}
