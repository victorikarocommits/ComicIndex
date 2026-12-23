import { useEffect, useMemo, useState } from 'react';
import { ERAS, SAGAS, loadCatalog, normalize } from './lib/catalog.js';

const VIEWS = [
  { id: 'lancamento', label: 'Ordem de lançamento' },
  { id: 'sagas', label: 'Sagas' },
  { id: 'franquias', label: 'Franquias' },
  { id: 'az', label: 'A–Z' },
];

const PAGE = 36;

function sortComics(comics, sort) {
  const byTitle = (a, b) => a.title.localeCompare(b.title, 'pt-BR');
  const byYear = (a, b) => (a.year ?? 9999) - (b.year ?? 9999) || byTitle(a, b);
  if (sort === 'ano-desc') return [...comics].sort((a, b) => byYear(b, a));
  if (sort === 'az') return [...comics].sort(byTitle);
  if (sort === 'za') return [...comics].sort((a, b) => byTitle(b, a));
  return [...comics].sort(byYear);
}

function Cover({ comic, large = false }) {
  const [failed, setFailed] = useState(false);
  if (!comic.cover || failed) {
    return (
      <div className={`cover cover-fallback${large ? ' cover-large' : ''}`} aria-hidden="true">
        <span>{comic.title.replace(/^(the|a|o)\s+/i, '').slice(0, 2).toUpperCase()}</span>
      </div>
    );
  }
  return (
    <img
      className={`cover${large ? ' cover-large' : ''}`}
      src={comic.cover}
      alt={`Capa de ${comic.title}`}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

function ComicCard({ comic, onOpen }) {
  return (
    <button type="button" className="card" onClick={() => onOpen(comic)}>
      <div className="card-cover">
        <Cover comic={comic} />
        {comic.year && <span className="year-badge">{comic.yearApprox ? `~${comic.year}` : comic.year}</span>}
        {comic.status === 'complete' && <span className="status-badge complete">Completo</span>}
        {comic.status === 'ongoing' && comic.progress && <span className="status-badge ongoing">{comic.progress}</span>}
      </div>
      <div className="card-body">
        <strong>{comic.title}</strong>
        {comic.brTitle && <span className="br-title">{comic.brTitle}</span>}
        <span className="card-meta">{comic.franchise}</span>
        {comic.sagas.length > 0 && <span className="saga-chip">{comic.sagas[0]}</span>}
      </div>
    </button>
  );
}

function Section({ title, subtitle, blurb, comics, onOpen, defaultOpen = true, emptyNote, emptyLink }) {
  const [expanded, setExpanded] = useState(false);
  const [open, setOpen] = useState(defaultOpen);
  const visible = expanded ? comics : comics.slice(0, PAGE);
  return (
    <section className="section">
      <header className="section-head">
        <button type="button" className="section-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
          <span className="section-title">{title}</span>
          {subtitle && <span className="section-range">{subtitle}</span>}
          <span className="section-count">{comics.length}</span>
          <span className="chevron" aria-hidden="true">{open ? '−' : '+'}</span>
        </button>
        {blurb && open && <p className="section-blurb">{blurb}</p>}
      </header>
      {open && (
        comics.length === 0 ? (
          <p className="empty-note">
            {emptyNote}{' '}
            {emptyLink && <a href={emptyLink} target="_blank" rel="noreferrer">Procurar no Timeline Comics</a>}
          </p>
        ) : (
          <>
            <div className="grid">
              {visible.map((comic) => <ComicCard key={comic.id} comic={comic} onOpen={onOpen} />)}
            </div>
            {comics.length > PAGE && (
              <button type="button" className="show-more" onClick={() => setExpanded(!expanded)}>
                {expanded ? 'Mostrar menos' : `Mostrar todos os ${comics.length}`}
              </button>
            )}
          </>
        )
      )}
    </section>
  );
}

function DetailModal({ comic, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!comic) return null;
  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={comic.title}>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Fechar">×</button>
        <Cover comic={comic} large />
        <div className="modal-body">
          <h2>{comic.title}</h2>
          {comic.brTitle && <p className="modal-br">No Brasil: <strong>{comic.brTitle}</strong></p>}
          <dl className="modal-meta">
            <div><dt>Lançamento</dt><dd>{comic.year ? `${comic.yearApprox ? 'por volta de ' : ''}${comic.year}` : 'sem ano no índice'}</dd></div>
            <div><dt>Era</dt><dd>{comic.era.name} ({comic.era.range})</dd></div>
            <div><dt>Franquia</dt><dd>{comic.franchise}</dd></div>
            <div><dt>Andamento no Timeline</dt><dd>{comic.progress || 'não informado'}</dd></div>
            {comic.sagas.length > 0 && <div><dt>Saga</dt><dd>{comic.sagas.join(' · ')}</dd></div>}
          </dl>
          <a className="open-link" href={comic.url} target="_blank" rel="noreferrer">
            Abrir no Timeline Comics ↗
          </a>
          <p className="modal-note">O link leva ao post da série/saga no Timeline Comics, onde ficam as edições em ordem de leitura.</p>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [state, setState] = useState({ loading: true, comics: [], source: '', updatedAt: '', error: '' });
  const [view, setView] = useState('lancamento');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [decade, setDecade] = useState('all');
  const [franchise, setFranchise] = useState('all');
  const [sort, setSort] = useState('ano-asc');
  const [selected, setSelected] = useState(null);

  const load = () => {
    setState((s) => ({ ...s, loading: true, error: '' }));
    loadCatalog()
      .then(({ comics, source, updatedAt }) => setState({ loading: false, comics, source, updatedAt, error: '' }))
      .catch((error) => setState({ loading: false, comics: [], source: '', updatedAt: '', error: String(error?.message || error) }));
  };

  useEffect(load, []);

  const franchises = useMemo(() => {
    const counts = new Map();
    for (const comic of state.comics) counts.set(comic.franchise, (counts.get(comic.franchise) || 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [state.comics]);

  const filtered = useMemo(() => {
    const q = normalize(query);
    return state.comics.filter((comic) => {
      if (status !== 'all' && comic.status !== status) return false;
      if (franchise !== 'all' && comic.franchise !== franchise) return false;
      if (decade !== 'all') {
        if (decade === 'sem-ano') { if (comic.year) return false; }
        else if (!comic.year || Math.floor(comic.year / 10) * 10 !== Number(decade)) return false;
      }
      if (!q) return true;
      const haystack = normalize(`${comic.title} ${comic.brTitle || ''} ${comic.franchise} ${comic.sagas.join(' ')} ${comic.year || ''}`);
      return q.split(' ').every((word) => haystack.includes(word));
    });
  }, [state.comics, query, status, decade, franchise]);

  const sections = useMemo(() => {
    if (view === 'sagas') {
      const sagas = sort === 'ano-desc' ? [...SAGAS].reverse() : SAGAS;
      return sagas.map((saga) => ({
        key: saga.name,
        title: saga.name,
        subtitle: `${saga.original} · ${saga.year}`,
        blurb: saga.blurb,
        comics: sortComics(filtered.filter((c) => c.sagas.includes(saga.name)), sort === 'az' || sort === 'za' ? sort : 'ano-asc'),
        emptyNote: 'Ainda sem entrada própria no índice do Timeline Comics.',
        emptyLink: `https://timelinecomics.blogspot.com/search?q=${encodeURIComponent(saga.original)}`,
      })).filter((section) => !query || section.comics.length > 0 || normalize(section.title).includes(normalize(query)));
    }
    if (view === 'franquias') {
      return franchises
        .map(([name]) => ({
          key: name,
          title: name,
          comics: sortComics(filtered.filter((c) => c.franchise === name), sort),
        }))
        .filter((section) => section.comics.length > 0);
    }
    if (view === 'az') {
      const groups = new Map();
      for (const comic of sortComics(filtered, 'az')) {
        const letter = normalize(comic.title).charAt(0).toUpperCase() || '#';
        const key = /[A-Z]/.test(letter) ? letter : '#';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(comic);
      }
      return [...groups.entries()].map(([letter, comics]) => ({ key: letter, title: letter, comics }));
    }
    const eras = sort === 'ano-desc' ? [...ERAS].reverse() : ERAS;
    return eras
      .map((era) => ({
        key: era.id,
        title: era.name,
        subtitle: era.range,
        blurb: era.blurb,
        comics: sortComics(filtered.filter((c) => c.era.id === era.id), sort),
      }))
      .filter((section) => section.comics.length > 0);
  }, [view, filtered, franchises, sort, query]);

  const stats = useMemo(() => {
    const years = state.comics.map((c) => c.year).filter(Boolean);
    return {
      total: state.comics.length,
      complete: state.comics.filter((c) => c.status === 'complete').length,
      sagas: SAGAS.filter((saga) => state.comics.some((c) => c.sagas.includes(saga.name))).length,
      from: years.length ? Math.min(...years) : null,
      to: years.length ? Math.max(...years) : null,
    };
  }, [state.comics]);

  return (
    <div className="app">
      <header className="hero">
        <div className="hero-inner">
          <p className="kicker">Marvel Comics · índice completo</p>
          <h1>COMIC<span>INDEX</span></h1>
          <p className="hero-sub">
            Todos os quadrinhos da Marvel do índice do{' '}
            <a href="https://timelinecomics.blogspot.com/p/marvel.html" target="_blank" rel="noreferrer">Timeline Comics</a>,
            separados por <strong>sagas</strong>, eras e <strong>ordem de lançamento</strong> — atualizado
            automaticamente pela API, sem cadastro manual.
          </p>
          {!state.loading && !state.error && (
            <div className="stats">
              <span><strong>{stats.total}</strong> séries e sagas</span>
              <span><strong>{stats.from}–{stats.to}</strong> de lançamento</span>
              <span><strong>{stats.sagas}</strong> grandes sagas com link</span>
              <span><strong>{stats.complete}</strong> completas no Timeline</span>
            </div>
          )}
        </div>
      </header>

      <div className="toolbar">
        <div className="toolbar-inner">
          <nav className="tabs" aria-label="Modo de visualização">
            {VIEWS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={view === item.id ? 'tab active' : 'tab'}
                onClick={() => setView(item.id)}
              >
                {item.label}
              </button>
            ))}
          </nav>
          <div className="filters">
            <input
              type="search"
              placeholder="Buscar título, saga, ano… (ex.: Guerra Civil, 1984)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Buscar quadrinhos"
            />
            <select value={decade} onChange={(e) => setDecade(e.target.value)} aria-label="Década">
              <option value="all">Todas as décadas</option>
              {[1930, 1940, 1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020].map((d) => (
                <option key={d} value={d}>Anos {d}</option>
              ))}
              <option value="sem-ano">Sem ano</option>
            </select>
            <select value={franchise} onChange={(e) => setFranchise(e.target.value)} aria-label="Franquia">
              <option value="all">Todas as franquias</option>
              {franchises.map(([name, count]) => (
                <option key={name} value={name}>{name} ({count})</option>
              ))}
            </select>
            <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Andamento">
              <option value="all">Completo e em andamento</option>
              <option value="complete">Só completos</option>
              <option value="ongoing">Só em andamento</option>
            </select>
            <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Ordenar">
              <option value="ano-asc">Lançamento: antigo → novo</option>
              <option value="ano-desc">Lançamento: novo → antigo</option>
              <option value="az">Título A–Z</option>
              <option value="za">Título Z–A</option>
            </select>
          </div>
          {!state.loading && !state.error && (
            <p className="result-count">
              {filtered.length} de {state.comics.length} entradas
              {query && <> para “{query}”</>}
              {view === 'sagas' && ' · nas sagas, cada seção traz a série principal e os tie-ins que o Timeline indexou'}
            </p>
          )}
        </div>
      </div>

      <main className="content">
        {state.loading && (
          <div className="loading">
            <div className="spinner" aria-hidden="true" />
            <p>Lendo o índice Marvel do Timeline Comics…</p>
          </div>
        )}
        {state.error && (
          <div className="error-box">
            <h2>Não consegui carregar o catálogo</h2>
            <p>{state.error}</p>
            <button type="button" className="show-more" onClick={load}>Tentar de novo</button>
          </div>
        )}
        {!state.loading && !state.error && sections.length === 0 && (
          <div className="error-box">
            <h2>Nada encontrado</h2>
            <p>Tenta outro termo ou limpa os filtros.</p>
            <button
              type="button"
              className="show-more"
              onClick={() => { setQuery(''); setStatus('all'); setDecade('all'); setFranchise('all'); }}
            >
              Limpar filtros
            </button>
          </div>
        )}
        {sections.map((section) => (
          <Section key={`${view}-${section.key}`} {...section} onOpen={setSelected} />
        ))}
      </main>

      <footer className="footer">
        <p>
          ComicIndex é um projeto de fã, sem afiliação com a Marvel. Capas, títulos e links vêm do{' '}
          <a href="https://timelinecomics.blogspot.com/p/marvel.html" target="_blank" rel="noreferrer">Timeline Comics</a>{' '}
          e são lidos automaticamente via <code>/api/comics</code> (índice Marvel + feed do Blogger).
          {state.updatedAt && <> Última leitura: {new Date(state.updatedAt).toLocaleString('pt-BR')}.</>}
        </p>
        <p>
          Código aberto em{' '}
          <a href="https://github.com/victorikarocommits/ComicIndex" target="_blank" rel="noreferrer">
            github.com/victorikarocommits/ComicIndex
          </a>
        </p>
      </footer>

      <DetailModal comic={selected} onClose={() => setSelected(null)} />
    </div>
  );
}
