import { useCallback, useEffect, useRef, useState } from 'react';
import { loadComicFile, loadProgress, removeComicFile, saveComicFile, saveProgress } from '../lib/library.js';

const IMAGE_RE = /\.(jpe?g|png|webp|gif|avif|bmp)$/i;
const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

async function pagesFromZip(file, onProgress) {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(file);
  const entries = Object.values(zip.files)
    .filter((entry) => !entry.dir && IMAGE_RE.test(entry.name) && !entry.name.includes('__MACOSX'))
    .sort((a, b) => natural(a.name, b.name));
  if (!entries.length) throw new Error('Não achei páginas (imagens) dentro desse arquivo.');
  const pages = [];
  for (let i = 0; i < entries.length; i += 1) {
    const blob = await entries[i].async('blob');
    pages.push({ name: entries[i].name, url: URL.createObjectURL(blob) });
    onProgress?.(i + 1, entries.length);
  }
  return pages;
}

async function pagesFromPdf(file, onProgress) {
  const pdfjs = await import('pdfjs-dist');
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const data = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data }).promise;
  const pages = [];
  for (let n = 1; n <= pdf.numPages; n += 1) {
    const page = await pdf.getPage(n);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    pages.push({ name: `Página ${n}`, url: URL.createObjectURL(blob) });
    onProgress?.(n, pdf.numPages);
  }
  return pages;
}

async function pagesFromFiles(files, onProgress) {
  const list = [...files];
  if (list.length === 1) {
    const [file] = list;
    if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') return pagesFromPdf(file, onProgress);
    if (/\.(cbz|zip)$/i.test(file.name)) return pagesFromZip(file, onProgress);
  }
  const images = list.filter((f) => IMAGE_RE.test(f.name) || f.type.startsWith('image/'))
    .sort((a, b) => natural(a.name, b.name));
  if (!images.length) throw new Error('Formato não reconhecido. Manda um .cbz, .zip, .pdf ou as imagens das páginas.');
  return images.map((f) => ({ name: f.name, url: URL.createObjectURL(f) }));
}

export default function Reader({ comic, storageId, episodeLabel, onClose, onLibraryChange }) {
  const libraryId = storageId || comic.id;
  const [pages, setPages] = useState([]);
  const [page, setPage] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [double, setDouble] = useState(false);
  const [flip, setFlip] = useState('');
  const [status, setStatus] = useState('checking'); // checking | empty | loading | ready | error
  const [progressText, setProgressText] = useState('');
  const [error, setError] = useState('');
  const [fileName, setFileName] = useState('');
  const [showThumbs, setShowThumbs] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const dragRef = useRef(null);
  const rootRef = useRef(null);
  const urlsRef = useRef([]);

  const step = double ? 2 : 1;
  const maxPage = Math.max(0, pages.length - step);

  const openPages = useCallback(async (files, { save = false } = {}) => {
    setStatus('loading');
    setError('');
    try {
      const loaded = await pagesFromFiles(files, (done, total) => {
        setProgressText(`Preparando páginas… ${done}/${total}`);
      });
      urlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      urlsRef.current = loaded.map((p) => p.url);
      setPages(loaded);
      const saved = loadProgress(libraryId);
      setPage(Math.min(saved, Math.max(0, loaded.length - 1)));
      setZoom(1);
      setPan({ x: 0, y: 0 });
      setStatus('ready');
      if (save && files.length === 1) {
        await saveComicFile(libraryId, files[0]).catch(() => {});
        onLibraryChange?.();
      }
    } catch (err) {
      setError(String(err?.message || err));
      setStatus(pages.length ? 'ready' : 'empty');
    }
  }, [libraryId, onLibraryChange, pages.length]);

  // Se já tem arquivo guardado pra esse quadrinho, abre direto nele.
  useEffect(() => {
    let cancelled = false;
    loadComicFile(libraryId).then((record) => {
      if (cancelled) return;
      if (record?.blob) {
        setFileName(record.name || '');
        const file = new File([record.blob], record.name || 'quadrinho.cbz', { type: record.type || '' });
        openPages([file]);
      } else {
        setStatus('empty');
      }
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [libraryId]);

  useEffect(() => () => urlsRef.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const goTo = useCallback((next, direction) => {
    setPage((current) => {
      const target = Math.max(0, Math.min(maxPage, next));
      if (target !== current) {
        setFlip(direction || (target > current ? 'next' : 'prev'));
        saveProgress(libraryId, target);
      }
      return target;
    });
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [libraryId, maxPage]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (status !== 'ready') return;
      if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); goTo(page + step, 'next'); }
      if (e.key === 'ArrowLeft') goTo(page - step, 'prev');
      if (e.key === '+' || e.key === '=') setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)));
      if (e.key === '-') setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goClose, goTo, page, step, status]);

  const onFiles = (files) => {
    if (!files?.length) return;
    setFileName(files[0].name);
    openPages([...files], { save: true });
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else rootRef.current?.requestFullscreen?.();
  };

  const onPointerDown = (e) => {
    if (zoom <= 1) return;
    dragRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e) => {
    if (!dragRef.current) return;
    setPan({ x: e.clientX - dragRef.current.x, y: e.clientY - dragRef.current.y });
  };
  const endDrag = () => { dragRef.current = null; };

  const visiblePages = double ? pages.slice(page, page + 2) : pages.slice(page, page + 1);

  return (
    <div className="reader" ref={rootRef} role="dialog" aria-modal="true" aria-label={`Lendo ${comic.title}`}>
      <header className="reader-bar">
        <button type="button" className="reader-btn" onClick={onClose}>← Voltar</button>
        <div className="reader-title">
          <strong>{comic.title}{episodeLabel ? ` — ${episodeLabel}` : ''}</strong>
          {fileName && <span>{fileName}</span>}
        </div>
        {status === 'ready' && (
          <div className="reader-tools">
            <button type="button" className="reader-btn" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))} aria-label="Diminuir zoom">−</button>
            <span className="zoom-label">{Math.round(zoom * 100)}%</span>
            <button type="button" className="reader-btn" onClick={() => setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))} aria-label="Aumentar zoom">+</button>
            <button type="button" className="reader-btn" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>Ajustar</button>
            <button type="button" className={`reader-btn${double ? ' active' : ''}`} onClick={() => setDouble(!double)}>
              {double ? '1 página' : '2 páginas'}
            </button>
            <button type="button" className={`reader-btn${showThumbs ? ' active' : ''}`} onClick={() => setShowThumbs(!showThumbs)}>Miniaturas</button>
            <button type="button" className="reader-btn" onClick={toggleFullscreen}>Tela cheia</button>
            <label className="reader-btn file-label">
              Trocar arquivo
              <input type="file" accept=".cbz,.zip,.pdf,image/*" multiple hidden onChange={(e) => onFiles(e.target.files)} />
            </label>
          </div>
        )}
      </header>

      {status === 'checking' && <div className="reader-center"><div className="spinner" /><p>Procurando na tua biblioteca…</p></div>}

      {status === 'loading' && (
        <div className="reader-center"><div className="spinner" /><p>{progressText || 'Abrindo o quadrinho…'}</p></div>
      )}

      {status === 'empty' && (
        <div
          className={`reader-drop${dragOver ? ' drag-over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); onFiles(e.dataTransfer.files); }}
        >
          {comic.cover && <img className="reader-drop-cover" src={comic.cover} alt="" referrerPolicy="no-referrer" />}
          <h2>Ler “{comic.title}”{episodeLabel ? ` · ${episodeLabel}` : '' } aqui</h2>
          <p>
            Arrasta o arquivo do quadrinho pra cá — <strong>.cbz</strong>, <strong>.zip</strong>,{' '}
            <strong>.pdf</strong> ou as <strong>imagens das páginas</strong>. Ele fica guardado só no
            teu navegador, ligado a esse título: da próxima vez, o leitor abre direto no
            visualizador, com zoom e virada de página.
          </p>
          {error && <p className="reader-error">{error}</p>}
          <label className="btn-primary file-label">
            Escolher arquivo
            <input type="file" accept=".cbz,.zip,.pdf,image/*" multiple hidden onChange={(e) => onFiles(e.target.files)} />
          </label>
          <a className="btn-ghost" href={comic.url} target="_blank" rel="noreferrer">
            Ainda não tenho o arquivo — ler no Timeline ↗
          </a>
        </div>
      )}

      {status === 'ready' && (
        <>
          <div
            className="reader-stage"
            onWheel={(e) => {
              if (!e.ctrlKey && !e.metaKey) return;
              e.preventDefault();
              setZoom((z) => Math.max(0.5, Math.min(4, +(z - Math.sign(e.deltaY) * 0.15).toFixed(2))));
            }}
          >
            <button type="button" className="page-nav prev" onClick={() => goTo(page - step, 'prev')} disabled={page === 0} aria-label="Página anterior">‹</button>
            <div
              className={`book${double ? ' double' : ''}`}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onDoubleClick={() => { setZoom(zoom > 1 ? 1 : 2); setPan({ x: 0, y: 0 }); }}
              style={{ cursor: zoom > 1 ? 'grab' : 'zoom-in' }}
            >
              <div
                key={page}
                className={`book-pages flip-${flip || 'next'}`}
                style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
                onAnimationEnd={() => setFlip('')}
              >
                {visiblePages.map((p) => (
                  <img key={p.url} className="reader-page" src={p.url} alt={p.name} draggable={false} />
                ))}
              </div>
              {double && <div className="book-spine" aria-hidden="true" />}
            </div>
            <button type="button" className="page-nav next" onClick={() => goTo(page + step, 'next')} disabled={page >= maxPage} aria-label="Próxima página">›</button>
          </div>

          {showThumbs && (
            <div className="thumbs">
              {pages.map((p, i) => (
                <button
                  key={p.url}
                  type="button"
                  className={i >= page && i < page + step ? 'thumb active' : 'thumb'}
                  onClick={() => goTo(double ? i - (i % 2) : i)}
                >
                  <img src={p.url} alt="" loading="lazy" />
                  <span>{i + 1}</span>
                </button>
              ))}
            </div>
          )}

          <footer className="reader-footer">
            <input
              type="range"
              min="0"
              max={maxPage}
              step={step}
              value={page}
              onChange={(e) => goTo(Number(e.target.value))}
              aria-label="Ir para a página"
            />
            <span>
              Página {page + 1}{double && pages[page + 1] ? `–${page + 2}` : ''} de {pages.length}
            </span>
            <button
              type="button"
              className="reader-btn subtle"
              onClick={async () => {
                await removeComicFile(libraryId).catch(() => {});
                onLibraryChange?.();
                setPages([]);
                setStatus('empty');
                setFileName('');
              }}
            >
              Remover da biblioteca
            </button>
          </footer>
        </>
      )}
    </div>
  );
}
