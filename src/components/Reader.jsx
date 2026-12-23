import { useCallback, useEffect, useRef, useState } from 'react';
import { loadComicFile, loadProgress, removeComicFile, saveComicFile, saveProgress } from '../lib/library.js';
import { connectDrive, downloadDriveFile, getDriveToken } from '../lib/drive.js';

const IMAGE_RE = /\.(jpe?g|png|webp|gif|avif|bmp)$/i;
const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

async function pagesFromZip(file) {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(file);
  const entries = Object.values(zip.files)
    .filter((entry) => !entry.dir && IMAGE_RE.test(entry.name) && !entry.name.includes('__MACOSX'))
    .sort((a, b) => natural(a.name, b.name));
  if (!entries.length) throw new Error('Não achei páginas (imagens) dentro desse arquivo.');
  // Preguiçoso: só descomprime a página quando ela entra na tela, então um
  // CBZ gigante abre na hora e não pesa na memória.
  return entries.map((entry) => ({
    name: entry.name,
    url: null,
    load: async () => URL.createObjectURL(await entry.async('blob')),
  }));
}

async function pagesFromPdf(file) {
  const pdfjs = await import('pdfjs-dist');
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const data = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data }).promise;
  // Preguiçoso: renderiza só a página exibida, não o PDF inteiro de uma vez.
  return Array.from({ length: pdf.numPages }, (_, i) => ({
    name: `Página ${i + 1}`,
    url: null,
    load: async () => {
      const page = await pdf.getPage(i + 1);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
      return URL.createObjectURL(blob);
    },
  }));
}

async function pagesFromFiles(files) {
  const list = [...files];
  if (list.length === 1) {
    const [file] = list;
    if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') return pagesFromPdf(file);
    const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    const isRar = head[0] === 0x52 && head[1] === 0x61 && head[2] === 0x72 && head[3] === 0x21;
    if (/\.cbr$/i.test(file.name) || isRar) {
      let mod = await import('../lib/cbr.js').catch(() => null);
      if (!mod?.openCbrPages) {
        // Aba aberta de versão antiga: o pedaço de código mudou de nome.
        const last = Number(sessionStorage.getItem('comicindex:chunk-reload') || 0);
        if (Date.now() - last > 60000) {
          sessionStorage.setItem('comicindex:chunk-reload', String(Date.now()));
          window.location.reload();
        }
        throw new Error('Atualizei o leitor — recarrega a página (F5) e abre de novo.');
      }
      return mod.openCbrPages(file, (entries) => entries.sort((a, b) => natural(a.name, b.name)));
    }
    if (/\.(cbz|zip)$/i.test(file.name)) return pagesFromZip(file);
  }
  const images = list.filter((f) => IMAGE_RE.test(f.name) || f.type.startsWith('image/'))
    .sort((a, b) => natural(a.name, b.name));
  if (!images.length) throw new Error('Formato não reconhecido. Manda um .cbz, .cbr, .zip, .pdf ou as imagens das páginas.');
  return images.map((f) => ({ name: f.name, url: URL.createObjectURL(f) }));
}

export default function Reader({ comic, storageId, episodeLabel, driveFile, onClose, onLibraryChange, nextEpisode }) {
  const libraryId = storageId || comic.id;
  const [pages, setPages] = useState([]);
  const [page, setPage] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [double, setDouble] = useState(false);
  const [flip, setFlip] = useState('');
  const [leaf, setLeaf] = useState(null);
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
      setProgressText('Abrindo o arquivo…');
      const loaded = await pagesFromFiles(files);
      urlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      urlsRef.current = loaded.map((p) => p.url).filter(Boolean);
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
      } else if (driveFile) {
        openFromCloud();
      } else {
        setStatus('empty');
      }
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [libraryId]);

  useEffect(() => () => urlsRef.current.forEach((url) => URL.revokeObjectURL(url)), []);

  useEffect(() => {
    if (!leaf) return undefined;
    const timer = setTimeout(() => setLeaf(null), 900);
    return () => clearTimeout(timer);
  }, [leaf]);

  const goTo = useCallback((next, direction) => {
    setPage((current) => {
      const target = Math.max(0, Math.min(maxPage, next));
      if (target !== current) {
        const dir = direction || (target > current ? 'next' : 'prev');
        setFlip(dir);
        setZoom(1);
        setPan({ x: 0, y: 0 });
        // Folha 3D: a página antiga gira em torno da lombada revelando a nova.
        setLeaf({ from: current, to: target, direction: dir, key: Date.now() });
        saveProgress(libraryId, target, pages.length);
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
  }, [onClose, goTo, page, step, status]);

  const openFromCloud = async () => {
    if (!driveFile) return;
    setStatus('loading');
    setProgressText('Baixando o episódio da tua nuvem…');
    setError('');
    try {
      // Pasta pública baixa sem login; só pede login se a ponte falhar.
      let file;
      try {
        file = await downloadDriveFile(driveFile);
      } catch {
        if (!getDriveToken()) await connectDrive();
        file = await downloadDriveFile(driveFile);
      }
      setFileName(file.name);
      // save: false — o arquivo continua só na nuvem, nada fica no aparelho.
      await openPages([file], { save: false });
    } catch (err) {
      setError(String(err?.message || err));
      setStatus('empty');
    }
  };

  const onFiles = (files) => {
    if (!files?.length) return;
    setFileName(files[0].name);
    openPages([...files], { save: true });
  };

  const [fullPage, setFullPage] = useState(() => Boolean(window.ComicIndexNative) || window.innerWidth <= 760);
  useEffect(() => {
    if (window.ComicIndexNative) window.ComicIndexNative.fullscreen(true);
    window.__comicBack = () => { onClose(); return true; };
    return () => { window.__comicBack = null; window.ComicIndexNative?.fullscreen(false); };
  }, []);
  const [showControls, setShowControls] = useState(false);
  const controlsTimer = useRef(null);
  const pokeControls = () => {
    setShowControls(true);
    clearTimeout(controlsTimer.current);
    controlsTimer.current = setTimeout(() => setShowControls(false), 3000);
  };
  const toggleFullscreen = async () => {
    // Celular: página ocupando a tela toda. Tenta fullscreen nativo e,
    // se o navegador não deixar, usa o modo página cheia do próprio leitor.
    if (document.fullscreenElement) { document.exitFullscreen(); setFullPage(false); return; }
    if (fullPage) { setFullPage(false); window.ComicIndexNative?.fullscreen(false); return; }
    setFullPage(true);
    window.ComicIndexNative?.fullscreen(true);
    try { await rootRef.current?.requestFullscreen?.(); } catch { /* fica no modo página cheia */ }
  };

  const pointersRef = useRef(new Map());
  const pinchRef = useRef(null);
  const onPointerDown = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2) {
      const [a, b] = [...pointersRef.current.values()];
      pinchRef.current = {
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        zoom,
        pan: { ...pan },
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      };
      dragRef.current = null;
    } else {
      dragRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y, startX: e.clientX, startY: e.clientY, moved: false };
    }
  };
  const onPointerMove = (e) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2 && pinchRef.current) {
      // Pinça: zoom focado no meio dos dois dedos.
      const [a, b] = [...pointersRef.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const nextZoom = Math.max(0.5, Math.min(5, pinchRef.current.zoom * (dist / pinchRef.current.dist)));
      setZoom(+nextZoom.toFixed(3));
      setPan({
        x: pinchRef.current.pan.x + (mid.x - pinchRef.current.mid.x),
        y: pinchRef.current.pan.y + (mid.y - pinchRef.current.mid.y),
      });
      return;
    }
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) dragRef.current.moved = true;
    if (zoom > 1) {
      setPan({ x: e.clientX - dragRef.current.x, y: e.clientY - dragRef.current.y });
    }
  };
  const endDrag = (e) => {
    const wasPinch = pointersRef.current.size >= 2;
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
    if (!wasPinch && dragRef.current?.moved && zoom <= 1) {
      // Arrastar pro lado vira a página, como folhear o quadrinho.
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        goTo(page + (dx < 0 ? step : -step), dx < 0 ? 'next' : 'prev');
      }
    }
    if (!pointersRef.current.size) dragRef.current = null;
  };

  useEffect(() => {
    if (status !== 'ready') return;
    let cancelled = false;
    const wanted = [page - 1, page, page + 1, page + 2].filter((i) => i >= 0 && i < pages.length);
    wanted.forEach(async (i) => {
      const item = pages[i];
      if (!item || item.url || !item.load) return;
      const url = await item.load().catch(() => null);
      if (!url) return;
      urlsRef.current.push(url);
      if (cancelled) return;
      setPages((current) => current.map((p, idx) => (idx === i && !p.url ? { ...p, url } : p)));
    });
    return () => { cancelled = true; };
  }, [page, pages, status]);

  const visiblePages = double ? pages.slice(page, page + 2) : pages.slice(page, page + 1);

  return (
    <div className={`reader${fullPage ? ' reader-full' : ''}${showControls ? ' show-controls' : ''}`} ref={rootRef} role="dialog" aria-modal="true" aria-label={`Lendo ${comic.title}`}>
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
            <input
              type="range" min="0.5" max="4" step="0.05" value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              aria-label="Zoom da página" className="zoom-slider"
            />
            <button type="button" className="reader-btn" onClick={() => setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))} aria-label="Aumentar zoom">+</button>
            <button type="button" className="reader-btn" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>Ajustar</button>
            <button type="button" className={`reader-btn${double ? ' active' : ''}`} onClick={() => setDouble(!double)}>
              {double ? '1 página' : '2 páginas'}
            </button>
            <button type="button" className={`reader-btn${showThumbs ? ' active' : ''}`} onClick={() => setShowThumbs(!showThumbs)}>Miniaturas</button>
            <button type="button" className="reader-btn" onClick={toggleFullscreen}>Tela cheia</button>
            <label className="reader-btn file-label">
              Trocar arquivo
              <input type="file" accept=".cbz,.cbr,.zip,.pdf,image/*" multiple hidden onChange={(e) => onFiles(e.target.files)} />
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
          <label className={driveFile ? 'btn-ghost file-label' : 'btn-primary file-label'}>
            Escolher arquivo
            <input type="file" accept=".cbz,.cbr,.zip,.pdf,image/*" multiple hidden onChange={(e) => onFiles(e.target.files)} />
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
            onClick={(e) => { if (fullPage && e.target.closest('.book')) pokeControls(); }}
            onWheel={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const cx = e.clientX - rect.left - rect.width / 2;
              const cy = e.clientY - rect.top - rect.height / 2;
              setZoom((z) => {
                const next = Math.max(0.5, Math.min(5, +(z - Math.sign(e.deltaY) * 0.2).toFixed(3)));
                const ratio = next / z;
                setPan((p) => ({ x: cx - (cx - p.x) * ratio, y: cy - (cy - p.y) * ratio }));
                return next;
              });
            }}
            onMouseMove={(e) => {
              if (zoom <= 1 || dragRef.current || e.pointerType === 'touch') return;
              const rect = e.currentTarget.getBoundingClientRect();
              const nx = (e.clientX - rect.left) / rect.width - 0.5;
              const ny = (e.clientY - rect.top) / rect.height - 0.5;
              setPan({ x: -nx * rect.width * (zoom - 1) * 0.55, y: -ny * rect.height * (zoom - 1) * 0.55 });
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
                className="book-pages"
                style={{ transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px))`, '--zoom': zoom }}

              >
                {visiblePages.map((p) => (p.url
                  ? <img key={p.name} className="reader-page" src={p.url} alt={p.name} draggable={false} />
                  : <div key={p.name} className="reader-page reader-page-loading"><div className="spinner" /></div>))}
              </div>
              {leaf && pages[leaf.from]?.url && (
                <div
                  key={leaf.key}
                  className={`leaf leaf-${leaf.direction}${double ? ' leaf-double' : ''}`}
                  onAnimationEnd={() => setLeaf(null)}
                  aria-hidden="true"
                >
                  <div className="leaf-face leaf-front">
                    <img src={pages[leaf.from].url} alt="" draggable={false} />
                    <span className="leaf-shade" />
                  </div>
                  <div className="leaf-face leaf-back">
                    {pages[leaf.to]?.url && <img src={pages[leaf.to].url} alt="" draggable={false} />}
                    <span className="leaf-shade" />
                  </div>
                </div>
              )}
              {double && zoom === 1 && <div className="book-spine" aria-hidden="true" />}
            </div>
            <button type="button" className="page-nav next" onClick={() => goTo(page + step, 'next')} disabled={page >= maxPage} aria-label="Próxima página">›</button>
          </div>

          {showThumbs && (
            <div className="thumbs">
              {pages.map((p, i) => (
                <button
                  key={p.name}
                  type="button"
                  className={i >= page && i < page + step ? 'thumb active' : 'thumb'}
                  onClick={() => goTo(double ? i - (i % 2) : i)}
                >
                  {p.url ? <img src={p.url} alt="" loading="lazy" /> : <span className="thumb-placeholder" />}
                  <span>{i + 1}</span>
                </button>
              ))}
            </div>
          )}

          <button type="button" className="float-back" onClick={onClose} aria-label="Sair do quadrinho">←</button>
          <nav className="float-nav" aria-label="Navegação da leitura">
            <button type="button" onClick={() => goTo(page - step, 'prev')} disabled={page === 0} aria-label="Página anterior">‹</button>
            <span>{page + 1} / {pages.length}</span>
            <button type="button" onClick={() => goTo(page + step, 'next')} disabled={page >= maxPage} aria-label="Próxima página">›</button>
            {nextEpisode && <button type="button" className="float-next-ep" onClick={nextEpisode.onClick}>Ep. {String(nextEpisode.episode).padStart(3, '0')} ▶</button>}
            <button type="button" onClick={toggleFullscreen} aria-label="Tela cheia">⛶</button>
          </nav>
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
            {nextEpisode && (
              <button type="button" className="reader-btn next-episode" onClick={nextEpisode.onClick}>
                Próximo episódio {String(nextEpisode.episode).padStart(3, '0')} ▶
              </button>
            )}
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
