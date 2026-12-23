// Capa que falta no índice: busca no próprio post do Timeline Comics
// (og:image do Blogger é a capa da série) e redireciona pra ela.
// Cada capa fica em cache na CDN por 30 dias, então o post só é lido uma vez.

const POST_RE = /^https?:\/\/timelinecomics\.blogspot\.com\/\d{4}\/\d{2}\/[^"'\s]+\.html$/i;

export default async function handler(req, res) {
  const url = String(req.query?.u || '');
  if (!POST_RE.test(url)) {
    res.status(400).json({ error: 'URL fora do Timeline Comics.' });
    return;
  }
  try {
    const page = await fetch(url.replace(/^http:/, 'https:'), {
      headers: { 'user-agent': 'ComicIndex/1.0 (+https://github.com/victorikarocommits/ComicIndex)' },
    });
    if (!page.ok) throw new Error(`post respondeu ${page.status}`);
    const html = await page.text();
    const match = html.match(/property=['"]og:image['"]\s+content=['"]([^'"]+)['"]/i)
      || html.match(/content=['"]([^'"]+)['"]\s+property=['"]og:image['"]/i)
      || html.match(/'postImageUrl':\s*'([^']+)'/);
    if (!match) {
      res.setHeader('Cache-Control', 's-maxage=86400');
      res.status(404).json({ error: 'Post sem capa.' });
      return;
    }
    const size = Math.min(1600, Math.max(200, Number(req.query?.s) || 800));
    const cover = match[1].replace(/\/(s\d+(-c)?|w\d+(-h\d+)?(-[a-z-]+)?)\//, `/s${size}/`);
    res.setHeader('Cache-Control', 's-maxage=2592000, stale-while-revalidate=604800');
    res.redirect(302, cover);
  } catch (error) {
    res.status(502).json({ error: 'Não consegui buscar a capa agora.', detail: String(error?.message || error) });
  }
}
