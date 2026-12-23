// ComicIndex API
// ----------------
// Fonte automática: o índice Marvel do Timeline Comics
// (https://timelinecomics.blogspot.com/p/marvel.html), que já traz, para cada
// série/saga: capa, título original, ano de lançamento, título no Brasil,
// andamento (Completo ou x/y) e o link do post com as edições.
//
// Esta função lê essa página no servidor (sem problema de CORS), transforma
// em JSON limpo e devolve para o front em React. Se a página mudar de formato
// e a leitura vier vazia, cai para a API de feeds do Blogger
// (/feeds/posts/summary), filtrando os posts "(Marvel)".
// O resultado fica em cache na CDN da Vercel por 1 dia.

const INDEX_URL = 'https://timelinecomics.blogspot.com/p/marvel.html';
const FEED_BASE = 'https://timelinecomics.blogspot.com/feeds/posts/summary';
const POST_RE = /^https?:\/\/timelinecomics\.blogspot\.com\/\d{4}\/\d{2}\/[^"'\s]+\.html$/i;

const ENTITIES = {
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'",
  '&apos;': "'", '&nbsp;': ' ', '&aacute;': 'á', '&eacute;': 'é',
  '&iacute;': 'í', '&oacute;': 'ó', '&uacute;': 'ú', '&atilde;': 'ã',
  '&otilde;': 'õ', '&ccedil;': 'ç', '&agrave;': 'à', '&ecirc;': 'ê',
  '&ocirc;': 'ô', '&uuml;': 'ü', '&ndash;': '–', '&mdash;': '—',
};

export function decodeEntities(text = '') {
  return text
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&[a-z]+;/gi, (m) => ENTITIES[m.toLowerCase()] ?? m);
}

function clean(text = '') {
  return decodeEntities(text).replace(/\s+/g, ' ').trim();
}

function coverUrl(src = '') {
  if (!src) return '';
  // Capas do Blogger aceitam trocar o tamanho no caminho: /s1600/ -> /s400/
  return src.replace(/\/(s\d+(-c)?|w\d+(-h\d+)?(-[a-z-]+)?)\//, '/s400/');
}

function parseProgress(raw = '') {
  const text = clean(raw);
  if (/complet/i.test(text)) return { status: 'complete', progress: 'Completo' };
  const m = text.match(/(\d+)\s*\/\s*(\d+)/);
  if (m) return { status: 'ongoing', progress: `${m[1]}/${m[2]}` };
  return { status: 'unknown', progress: '' };
}

function stripProgress(raw = '') {
  return clean(raw)
    .replace(/^andamento\b/i, '')
    .replace(/\btitulo original\b.*$/i, '')
    .replace(/\bcompletos?\b\.?$/i, '')
    .replace(/\d+\s*\/\s*\d+\s*$/, '')
    .trim();
}

const JUNK_TITLES = new Set(['aqui', 'deixe o seu pedido aqui', 'linha do tempo', 'marvel', 'dc', 'indice', 'índice']);

function normalizeTitle(title = '') {
  return title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\(marvel\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/\s+(19[3-9]\d|20[0-4]\d)$/, '');
}

// Junta duplicatas (a mesma série aparece na tabela e em listas de texto),
// ficando com a versão mais completa de cada uma.
export function mergeComics(list) {
  const byKey = new Map();
  const score = (c) => (c.cover ? 2 : 0) + (c.brTitle ? 2 : 0) + (c.year ? 1 : 0) + (c.progress ? 1 : 0);
  for (const comic of list) {
    if (JUNK_TITLES.has(normalizeTitle(comic.title)) || /^volume \d+$/.test(normalizeTitle(comic.title))) continue;
    if (comic.brTitle && ['inscrever se', 'assinar', 'subscribe'].includes(normalizeTitle(comic.brTitle))) comic.brTitle = '';
    const key = `${comic.url}|${normalizeTitle(comic.title)}`;
    const existing = byKey.get(key);
    if (!existing) { byKey.set(key, { ...comic, id: key }); continue; }
    const [keep, other] = score(comic) > score(existing) ? [comic, existing] : [existing, comic];
    byKey.set(key, {
      ...other, ...keep, id: key,
      cover: keep.cover || other.cover,
      brTitle: keep.brTitle || other.brTitle,
      year: keep.year || other.year,
      progress: keep.progress || other.progress,
      status: keep.status !== 'unknown' ? keep.status : other.status,
      labels: keep.labels || other.labels,
    });
  }
  // Segunda passada: mesmo título + mesmo ano em posts diferentes é a mesma
  // série cadastrada duas vezes no índice; fica a versão mais completa.
  const byTitleYear = new Map();
  for (const comic of byKey.values()) {
    if (!comic.year) { byTitleYear.set(comic.id, comic); continue; }
    const key = `${normalizeTitle(comic.title)}|${comic.year}`;
    const existing = byTitleYear.get(key);
    if (!existing || score(comic) > score(existing)) {
      byTitleYear.set(key, existing ? { ...existing, ...comic, cover: comic.cover || existing.cover, brTitle: comic.brTitle || existing.brTitle } : comic);
    }
  }
  return [...byTitleYear.values()];
}

// Transforma o HTML do índice numa lista de linhas, marcando cada link de
// post como [[url|texto]] ou [[url|img:capa]]. A partir daí o padrão de cada
// entrada fica fácil de reconhecer, mesmo com o HTML bagunçado do Blogger.
function htmlToLines(html) {
  let body = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');

  body = body.replace(
    /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
    (_, href, inner) => {
      const url = decodeEntities(href).split('#')[0].split('?')[0];
      if (!POST_RE.test(url)) return ` ${inner} `;
      const img = inner.match(/<img\b[^>]*(?:src|data-src)=["']([^"']+)["']/i);
      const text = clean(inner.replace(/<[^>]+>/g, ' '));
      const payload = img ? `img:${decodeEntities(img[1])}` : text;
      return `\n[[${url}|${payload}]]\n`;
    },
  );

  // Imagens soltas (sem link) também podem ser a capa da entrada seguinte.
  body = body.replace(/<img\b[^>]*(?:src|data-src)=["']([^"']+)["'][^>]*>/gi,
    (_, src) => `\n[[img:${decodeEntities(src)}]]\n`);

  body = body.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|td|li|h\d|table)>/gi, '\n');
  body = body.replace(/<[^>]+>/g, ' ');

  return decodeEntities(body)
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

const LINK_LINE = /^\[\[(https?:\/\/[^\]|]+)\|(.*)\]\]$/;
const IMG_LINE = /^\[\[img:(.+)\]\]$/;
const YEAR_RE = /\b(19[3-9]\d|20[0-4]\d)\b/;

export function parseTimelineIndex(html) {
  const lines = htmlToLines(html);
  const comics = [];
  const seen = new Set();
  let pendingCover = '';

  const nextText = (from, max = 6) => {
    const out = [];
    for (let i = from; i < Math.min(lines.length, from + max); i += 1) {
      if (LINK_LINE.test(lines[i]) || IMG_LINE.test(lines[i])) break;
      out.push(lines[i]);
    }
    return out;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const imgOnly = lines[i].match(IMG_LINE);
    if (imgOnly) { pendingCover = imgOnly[1]; continue; }

    const link = lines[i].match(LINK_LINE);
    if (!link) continue;
    const [, url, payload] = link;

    if (payload.startsWith('img:')) { pendingCover = payload.slice(4); continue; }
    const title = clean(payload).replace(/\s*\(marvel\)\s*$/i, '').replace(/\s*-\s*(19[3-9]\d|20[0-4]\d)\s*$/, '').trim();
    if (!title || title.length < 2) continue;

    // Ano: só aceita quando está colado na entrada (linha anterior só com o
    // ano, nas entradas em texto, ou logo depois do título, nas tabelas).
    // Pegar de longe traz o ano da entrada vizinha.
    const before = lines.slice(Math.max(0, i - 3), i).join(' ');
    const afterLines = nextText(i + 1, 8);
    const after = afterLines.join(' ');

    let year = null;
    const titleYear = title.match(YEAR_RE);
    const prevLine = lines[i - 1] || '';
    if (/^(19[3-9]\d|20[0-4]\d)$/.test(prevLine)) year = Number(prevLine);
    else if (afterLines[0] && /^(19[3-9]\d|20[0-4]\d)\b/.test(afterLines[0])) year = Number(afterLines[0].match(YEAR_RE)[1]);
    else if (/titulo original/i.test(before)) {
      const near = afterLines.slice(0, 2).join(' ').match(YEAR_RE);
      if (near) year = Number(near[1]);
    }
    if (!year && titleYear && Number(titleYear[1]) >= 1939) year = Number(titleYear[1]);

    // Título no Brasil + andamento ficam depois de "Titulo no Brasil Andamento".
    let brTitle = '';
    let progressRaw = '';
    const brIdx = afterLines.findIndex((l) => /titulo no brasil/i.test(l));
    if (brIdx >= 0) {
      const rest = afterLines.slice(brIdx + 1).join(' ');
      progressRaw = rest;
      brTitle = stripProgress(rest.replace(YEAR_RE, ''));
    } else if (/complet/i.test(afterLines[0] || '') || /^\d+\s*\/\s*\d+$/.test(afterLines[0] || '')) {
      progressRaw = afterLines[0];
    }

    const key = `${url}|${title.toLowerCase()}|${year ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const { status, progress } = parseProgress(progressRaw);
    comics.push({
      id: key,
      title,
      brTitle: brTitle && brTitle.toLowerCase() !== title.toLowerCase() ? brTitle : '',
      year,
      cover: coverUrl(pendingCover),
      url,
      status,
      progress,
    });
    pendingCover = '';
  }

  return comics;
}

// ---- Fallback: API de feeds do Blogger -------------------------------------

function parseFeedEntry(entry) {
  const rawTitle = clean(entry.title?.$t || '');
  const url = (entry.link || []).find((l) => l.rel === 'alternate')?.href || '';
  if (!url || !/\(marvel\)\s*$/i.test(rawTitle)) return null;

  const title = rawTitle.replace(/\s*-\s*(19|20)\d{2}\s*\(marvel\)\s*$/i, '').replace(/\s*\(marvel\)\s*$/i, '').trim();
  const summary = entry.summary?.$t || '';
  const yearMatch = rawTitle.match(YEAR_RE) || summary.match(/Titulo Original\s*Ano\s*\n?[^\n]*\n?\s*(19[3-9]\d|20[0-4]\d)/i) || summary.match(YEAR_RE);
  const brMatch = summary.match(/Titulo no Brasil\s*Andamento\s*\n?([^\n]+)/i);
  const { status, progress } = parseProgress(summary.slice(0, 400));

  return {
    id: `${url}|${title.toLowerCase()}`,
    title,
    brTitle: brMatch ? stripProgress(brMatch[1]) : '',
    year: yearMatch ? Number(yearMatch[1]) : null,
    cover: coverUrl(entry['media$thumbnail']?.url || ''),
    url,
    status,
    progress,
    labels: (entry.category || []).map((c) => c.term),
  };
}

async function fetchFromFeed(fetchImpl) {
  const starts = [1, 501, 1001, 1501, 2001];
  const pages = await Promise.all(starts.map(async (start) => {
    const res = await fetchImpl(`${FEED_BASE}?alt=json&max-results=500&start-index=${start}`, {
      headers: { 'user-agent': 'ComicIndex/1.0 (+https://github.com/victorikarocommits/ComicIndex)' },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data.feed?.entry || [];
  }));
  const comics = [];
  for (const entries of pages) {
    for (const entry of entries) {
      const comic = parseFeedEntry(entry);
      if (comic) comics.push(comic);
    }
  }
  return comics;
}

export async function loadComics(fetchImpl = fetch) {
  let comics = [];
  let source = 'timeline-index';
  try {
    const res = await fetchImpl(INDEX_URL, {
      headers: { 'user-agent': 'ComicIndex/1.0 (+https://github.com/victorikarocommits/ComicIndex)' },
    });
    if (res.ok) comics = parseTimelineIndex(await res.text());
  } catch {
    comics = [];
  }
  // O índice para por volta de 2019; o feed do Blogger traz os posts
  // "(Marvel)" mais novos que ainda não entraram no índice. Junta os dois,
  // com o índice mandando nos dados (capa, título BR e andamento).
  const indexCount = comics.length;
  try {
    const fromFeed = await fetchFromFeed(fetchImpl);
    if (fromFeed.length) {
      comics = mergeComics([...comics, ...fromFeed]);
      source = indexCount >= 100 ? 'timeline-index+blogger-feed' : 'blogger-feed';
    } else {
      comics = mergeComics(comics);
    }
  } catch {
    comics = mergeComics(comics);
  }
  comics.sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.title.localeCompare(b.title));
  return { source, total: comics.length, updatedAt: new Date().toISOString(), comics };
}

export default async function handler(req, res) {
  try {
    const data = await loadComics();
    res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=604800');
    res.status(200).json(data);
  } catch (error) {
    res.status(502).json({ error: 'Não consegui ler o índice do Timeline Comics agora.', detail: String(error?.message || error) });
  }
}
