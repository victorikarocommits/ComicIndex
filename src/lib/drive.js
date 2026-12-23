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

export function getDriveClientId() {
  return localStorage.getItem(CLIENT_ID_KEY) || '';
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
  const q = `trashed = false and (${nameClauses}) and (name contains '.cbz' or name contains '.zip' or name contains '.pdf')`;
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
  const res = await driveFetch(`files/${encodeURIComponent(file.id)}?alt=media`);
  const blob = await res.blob();
  return new File([blob], file.name || 'quadrinho.cbz', { type: blob.type || '' });
}
