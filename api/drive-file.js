// Baixa um arquivo PÚBLICO do Google Drive (pasta "qualquer pessoa com o
// link") sem login, servindo de ponte pro navegador (sem CORS do Drive).
export default async function handler(req, res) {
  const id = String(req.query.id || '');
  if (!/^[A-Za-z0-9_-]{10,}$/.test(id)) {
    res.status(400).json({ error: 'id inválido' });
    return;
  }
  const url = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`;
  const upstream = await fetch(url, { redirect: 'follow' });
  if (!upstream.ok || !upstream.body) {
    res.status(upstream.status || 502).json({ error: 'não consegui baixar do Drive' });
    return;
  }
  const type = upstream.headers.get('content-type') || 'application/octet-stream';
  if (type.includes('text/html')) {
    res.status(403).json({ error: 'arquivo não está público no Drive' });
    return;
  }
  res.setHeader('content-type', type);
  const length = upstream.headers.get('content-length');
  if (length) res.setHeader('content-length', length);
  res.setHeader('cache-control', 'no-store');
  const reader = upstream.body.getReader();
  for (;;) {
    // eslint-disable-next-line no-await-in-loop
    const { done, value } = await reader.read();
    if (done) break;
    res.write(Buffer.from(value));
  }
  res.end();
}
