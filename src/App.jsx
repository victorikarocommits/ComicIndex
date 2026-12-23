import { useEffect, useMemo, useRef, useState } from 'react';
import { ERAS, SAGAS, enrich, franchiseFor, loadCatalog, normalize } from './lib/catalog.js';
import { listSavedComicIds, loadAllProgress, loadMyList, saveComicFile, saveMyList } from './lib/library.js';
import Reader from './components/Reader.jsx';
import {
  connectDrive, getDriveClientId, getDriveFolder, listDriveFolderComics, loadCloudComicIds,
  downloadDriveFile, loadCollection, loadDefaultLink, loadDriveLinks, parseDriveFolderId, saveCloudComicIds, saveDriveLinks, searchDriveComics,
  setDriveClientId, setDriveFolder,
} from './lib/drive.js';

const VIEWS = [
  { id: 'inicio', label: 'Início', path: '/' },
  { id: 'continuar-lendo', label: 'Continuar lendo', path: '/continuar-lendo' },
  { id: 'lancamento', label: 'Ordem de lançamento', path: '/lancamento' },
  { id: 'sagas', label: 'Sagas', path: '/sagas' },
  { id: 'franquias', label: 'Franquias', path: '/franquias' },
  { id: 'minha-lista', label: 'Minha lista', path: '/minha-lista' },
  { id: 'az', label: 'A–Z', path: '/az' },
];
const viewPath = (id) => VIEWS.find((v) => v.id === id)?.path || '/';
const comicPath = (comic) => `/comic/${comic.slug}`;

function sortComics(comics, sort) {
  const byTitle = (a, b) => a.title.localeCompare(b.title, 'pt-BR');
  const byYear = (a, b) => (a.year ?? 9999) - (b.year ?? 9999) || byTitle(a, b);
  if (sort === 'ano-desc') return [...comics].sort((a, b) => byYear(b, a));
  if (sort === 'az') return [...comics].sort(byTitle);
  if (sort === 'za') return [...comics].sort((a, b) => byTitle(b, a));
  return [...comics].sort(byYear);
}

// Sem capa no índice, busca a capa do próprio post no Timeline (cacheada).
const coverSrc = (comic, size = 800) => (comic.cover
  ? comic.cover.replace(/\/s\d+\//, `/s${size}/`)
  : `/api/cover?u=${encodeURIComponent(comic.url)}&s=${size}`);

function Tile({ comic, onOpen, saved, inList, inCloud, cloudSynced }) {
  const [failed, setFailed] = useState(false);
  return (
    <a
      className="tile"
      href={comicPath(comic)}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onOpen(comic);
      }}
    >
      {!failed ? (
        <img src={coverSrc(comic, 800)} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      ) : (
        <span className="tile-fallback">{comic.title.replace(/^(the|a|o)\s+/i, '').slice(0, 2).toUpperCase()}</span>
      )}
      <span className="tile-shade" aria-hidden="true" />
      <span className="tile-info">
        <strong>{comic.title}</strong>
        <small>
          {comic.year ? `${comic.yearApprox ? '~' : ''}${comic.year}` : 'sem ano'}
          {comic.brTitle ? ` · ${comic.brTitle}` : ''}
        </small>
      </span>
      {inCloud
        ? <span className="tile-badge cloud">☁ Disponível no ComicIndex</span>
        : cloudSynced
          ? <span className="tile-badge timeline">Timeline</span>
          : saved
            ? <span className="tile-badge saved">▶ na biblioteca</span>
            : comic.status === 'complete'
              ? <span className="tile-badge">Completo</span>
              : null}
      {inList && <span className="tile-badge list">✓</span>}
    </a>
  );
}

function WideTile({ comic, onOpen, inCloud, cloudSynced }) {
  const progress = loadAllProgress()
    .filter((entry) => entry.id.split('#ep')[0] === comic.id)
    .sort((a, b) => b.at - a.at)[0];
  const pct = progress?.total ? Math.min(100, Math.round(((progress.page + 1) / progress.total) * 100)) : 0;
  const left = progress?.total ? Math.max(0, progress.total - progress.page - 1) : null;
  const ep = progress?.id.includes('#ep') ? Number(progress.id.split('#ep')[1]) : null;
  return (
    <a className="wide-tile" href={`/comic/${comic.slug}`} onClick={(e) => { e.preventDefault(); onOpen(comic); }}>
      <span className="wide-art">
        {comic.cover || comic.url ? <img src={coverSrc(comic, 800)} alt="" loading="lazy" /> : <span className="tile-fallback">{comic.title.slice(0,2).toUpperCase()}</span>}
        {inCloud
          ? <span className="tile-badge cloud">☁ Disponível no ComicIndex</span>
          : cloudSynced ? <span className="tile-badge timeline">Timeline</span> : null}
        {pct > 0 && <span className="wide-progress"><span style={{ width: `${pct}%` }} /></span>}
      </span>
      {left !== null && <span className="wide-left">Restam {left} página{left === 1 ? '' : 's'}{ep ? ` · Episódio ${String(ep).padStart(3, '0')}` : ''}</span>}
      <span className="wide-title">{comic.brTitle || comic.title}</span>
      <span className="wide-meta">{comic.year || ''}{comic.franchise ? ` · ${comic.franchise}` : ''}</span>
    </a>
  );
}

function Row({ title, subtitle, blurb, comics, onOpen, savedIds, myList, cloudIds, cloudSynced, emptyNote, emptyLink, featured, wide, grid }) {
  const trackRef = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const scroll = (dir) => {
    const el = trackRef.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: 'smooth' });
  };
  if (!comics.length && !emptyNote) return null;
  return (
    <section className={featured ? 'row row-featured' : 'row'}>
      <header className="row-head">
        <h2>{title}</h2>
        {subtitle && <span className="row-subtitle">{subtitle}</span>}
        <span className="row-count">{comics.length}</span>
        {comics.length > 6 && (
          <button type="button" className="row-expand" onClick={() => setExpanded(!expanded)}>
            {expanded ? 'Ver em fileira' : 'Ver todos'}
          </button>
        )}
      </header>
      {blurb && <p className="row-blurb">{blurb}</p>}
      {comics.length === 0 ? (
        <p className="empty-note">
          {emptyNote}{' '}
          {emptyLink && <a href={emptyLink} target="_blank" rel="noreferrer">Procurar no Timeline Comics</a>}
        </p>
      ) : expanded || grid ? (
        <div className={wide ? 'wide-grid' : 'tile-grid'}>
          {comics.map((comic) => (wide
            ? <WideTile key={comic.id} comic={comic} onOpen={onOpen} inCloud={cloudIds?.has(comic.id)} cloudSynced={cloudSynced} />
            : <Tile key={comic.id} comic={comic} onOpen={onOpen} saved={savedIds.has(comic.id)} inList={myList.has(comic.id)} inCloud={cloudIds?.has(comic.id)} cloudSynced={cloudSynced} />))}
        </div>
      ) : (
        <div className="row-wrap">
          <button type="button" className="row-arrow left" onClick={() => scroll(-1)} aria-label={`Voltar em ${title}`}>‹</button>
          <div className="row-track" ref={trackRef}>
            {comics.map((comic) => (wide
              ? <WideTile key={comic.id} comic={comic} onOpen={onOpen} inCloud={cloudIds?.has(comic.id)} cloudSynced={cloudSynced} />
              : <Tile key={comic.id} comic={comic} onOpen={onOpen} saved={savedIds.has(comic.id)} inList={myList.has(comic.id)} inCloud={cloudIds?.has(comic.id)} cloudSynced={cloudSynced} />))}
          </div>
          <button type="button" className="row-arrow right" onClick={() => scroll(1)} aria-label={`Avançar em ${title}`}>›</button>
        </div>
      )}
    </section>
  );
}


const cloudSyncState = { running: false, feedback: '' };

function CloudSync({ comics, onSynced }) {
  const [folderInput, setFolderInput] = useState(() => getDriveFolder());
  const [clientIdInput, setClientIdInput] = useState(() => getDriveClientId());
  const [busy, setBusy] = useState(cloudSyncState.running);
  const [feedback, setFeedbackState] = useState(cloudSyncState.feedback);
  const [open, setOpen] = useState(false);
  const setFeedback = (value) => { cloudSyncState.feedback = value; setFeedbackState(value); };
  useEffect(() => {
    const timer = setInterval(() => {
      setBusy(cloudSyncState.running);
      setFeedbackState(cloudSyncState.feedback);
    }, 600);
    return () => clearInterval(timer);
  }, []);
  const cloudCount = loadCloudComicIds().size;

  const exportLink = () => {
    const payload = {
      app: 'comicindex',
      version: 1,
      folder: getDriveFolder(),
      links: loadDriveLinks(),
      cloudIds: [...loadCloudComicIds()],
    };
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'comicindex-vinculo.json';
    a.click();
    URL.revokeObjectURL(url);
    setFeedback('Arquivo de vínculo baixado. Manda ele pra outra pessoa importar aqui no painel "Minha nuvem" — ela só precisa conectar o Drive dela (com a pasta compartilhada com o e-mail dela) e ler.');
  };

  const importLink = async (fileList) => {
    const file = fileList?.[0];
    if (!file) return;
    try {
      const payload = JSON.parse(await file.text());
      if (payload.app !== 'comicindex' || !payload.links) throw new Error('Esse arquivo não é um vínculo do ComicIndex.');
      saveDriveLinks(payload.links);
      const ids = new Set(payload.cloudIds || []);
      saveCloudComicIds(ids);
      if (payload.folder) { setDriveFolder(payload.folder); setFolderInput(payload.folder); }
      localStorage.setItem('comicindex:cloud-synced', '1');
      onSynced?.(ids);
      setFeedback(`Vínculo importado: ${Object.keys(payload.links).length} episódio(s) em ${ids.size} quadrinho(s), já com as tags. Agora conecta teu Drive pra ler — a pasta precisa estar compartilhada com o teu e-mail.`);
    } catch (err) {
      setFeedback(String(err?.message || err));
    }
  };

  const sync = async () => {
    const folderId = parseDriveFolderId(folderInput);
    if (!folderId) { setFeedback('Cola o link da pasta do teu Drive (drive.google.com/drive/folders/...).'); return; }
    if (cloudSyncState.running) { setFeedback('Já tem uma sincronização rodando em segundo plano — pode navegar pelo site que ela continua.'); return; }
    cloudSyncState.running = true;
    setBusy(true);
    setFeedback('');
    try {
      if (clientIdInput.trim()) setDriveClientId(clientIdInput);
      setDriveFolder(folderInput.trim());
      await connectDrive();
      let scanned = 0;
      setFeedback('Lendo tua pasta no Drive em segundo plano… pode navegar pelo site, só não fecha a aba.');
      const files = await listDriveFolderComics(folderId, {
        onProgress: (found) => {
          scanned += found;
          setFeedback(`Lendo tua pasta no Drive em segundo plano… ${scanned} arquivo(s) encontrado(s) até agora. Pode navegar pelo site, só não fecha a aba.`);
        },
      });
      if (!files.length) {
        setFeedback('Não achei .cbz/.zip/.pdf nessa pasta (nem nas subpastas). Confere se é a pasta certa e se tu entrou com a conta dona dela.');
        return;
      }
      const stop = new Set(['the', 'a', 'o', 'de', 'da', 'do', 'e', 'vs', 'vol', 'volume', 'marvel']);
      const catalog = comics.map((comic) => ({
        comic,
        tokens: normalize(comic.title).split(' ').filter((w) => w.length > 2 && !stop.has(w)).map((w) => (w === 'children' ? 'childrens' : w)),
        brTokens: normalize(comic.brTitle || '').split(' ').filter((w) => w.length > 2 && !stop.has(w)),
      })).filter((entry) => entry.tokens.length);
      const links = { ...loadDriveLinks() };
      const matchedComics = new Set();
      let linked = 0;
      let fallbackLinked = 0;
      let noTitle = 0;
      let noEpisode = 0;
      const unmatched = [];
      const PT_ALIASES = [
        ['vingadores', 'avengers'], ['homem aranha', 'spider man'], ['capitao america', 'captain america'],
        ['homem de ferro', 'iron man'], ['quarteto fantastico', 'fantastic four'], ['demolidor', 'daredevil'],
        ['justiceiro', 'punisher'], ['guardioes da galaxia', 'guardians of the galaxy'],
        ['pantera negra', 'black panther'], ['doutor estranho', 'doctor strange'],
        ['viuva negra', 'black widow'], ['gaviao arqueiro', 'hawkeye'],
        ['feiticeira escarlate', 'scarlet witch'], ['motoqueiro fantasma', 'ghost rider'],
        ['punho de ferro', 'iron fist'], ['defensores', 'defenders'], ['inumanos', 'inhumans'],
        ['eternos', 'eternals'], ['capita marvel', 'captain marvel'], ['mulher hulk', 'she hulk'],
        ['homem formiga', 'ant man'], ['vespa', 'wasp'], ['falcao', 'falcon'],
        ['soldado invernal', 'winter soldier'], ['carnificina', 'carnage'],
        ['doutor destino', 'doctor doom'], ['tempestade', 'storm'], ['ciclope', 'cyclops'],
        ['homem de gelo', 'iceman'], ['noturno', 'nightcrawler'], ['vampira', 'rogue'],
        ['novos vingadores', 'new avengers'], ['jovens vingadores', 'young avengers'],
        ['vingadores secretos', 'secret avengers'], ['fabulosos x men', 'uncanny x men'],
        ['novos x men', 'new x men'], ['x men', 'x men'], ['homem aranha supremo', 'ultimate spider man'],
        ['guerras secretas', 'secret wars'], ['guerra civil', 'civil war'],
        ['dinastia m', 'house of m'], ['era do apocalipse', 'age of apocalypse'],
        ['desafio infinito', 'infinity gauntlet'], ['guerra infinita', 'infinity war'],
        ['invasao secreta', 'secret invasion'], ['reinado sombrio', 'dark reign'],
        ['essencia do medo', 'fear itself'], ['era de ultron', 'age of ultron'],
        ['pecado original', 'original sin'], ['imperio secreto', 'secret empire'],
        ['guerra dos reinos', 'war of the realms'], ['rei das trevas', 'king in black'],
        ['cacada sangrenta', 'blood hunt'], ['queda de x', 'fall of x'],
        ['saga da fenix negra', 'dark phoenix saga'], ['dias de um futuro esquecido', 'days of future past'],
        ['massacre de mutantes', 'mutant massacre'], ['planeta hulk', 'planet hulk'],
        ['hulk contra o mundo', 'world war hulk'], ['cerco', 'siege'], ['inferno', 'inferno'],
        ['atos de vinganca', 'acts of vengeance'], ['saga do clone', 'clone saga'], ['cruzada da inocencia', 'childrens crusade'], ['cruzada infantil', 'childrens crusade'], ['o proprio medo', 'fear itself'],
  ['herois despedacados', 'avengers disassembled'], ['era heroica', 'heroic age'],
  ['terra x', 'earth x'], ['o que aconteceria se', 'what if'], ['mutante x', 'mutant x'],
      ];

      // Mapa manual: pasta da coleção dele (nome em PT, como ele organiza)
      // -> série/saga certa do catálogo. Feito saga por saga e série por
      // série, porque o casamento automático por palavras erra justamente
      // nos nomes traduzidos e nos volumes.
      const MANUAL_MAP = [
        // Séries principais (nome da pasta em PT -> título original)
        
        ['novos vingadores', 'New Avengers'], ['poderosos vingadores', 'Mighty Avengers'],
        ['vingadores secretos', 'Secret Avengers'], ['jovens vingadores', 'Young Avengers'],
        ['vingadores a iniciativa', 'Avengers: The Initiative'], ['a iniciativa', 'Avengers: The Initiative'],
        ['vingadores sombrios', 'Dark Avengers'], ['vingadores da costa oeste', 'West Coast Avengers'],
        ['supremos', 'The Ultimates'], ['ultimates', 'The Ultimates'],
         ['fabulosos x men', 'Uncanny X-Men'], ['novos x men', 'New X-Men'],
        ['x men legado', 'X-Men: Legacy'], ['x force', 'X-Force'], ['x factor', 'X-Factor'],
        ['novos mutantes', 'New Mutants'], ['geracao x', 'Generation X'], ['excalibur', 'Excalibur'],
        ['arma x', 'Weapon X'], 
        
        ['homem aranha', 'The Amazing Spider-Man'], ['espetacular homem aranha', 'The Spectacular Spider-Man'],
        ['teia do homem aranha', 'Web of Spider-Man'], ['homem aranha supremo', 'Ultimate Spider-Man'],
        ['homem aranha 2099', 'Spider-Man 2099'], 
        ['quarteto fantastico', 'Fantastic Four'], ['surfista prateado', 'Silver Surfer'],
        
        ['capitao america', 'Captain America'], ['soldado invernal', 'Winter Soldier'],
         ['homem de ferro', 'Iron Man'], ['maquina de combate', 'War Machine'],
        
        ['mulher hulk', 'She-Hulk'], ['hulk vermelho', 'Red Hulk'],
        ['demolidor', 'Daredevil'], ['justiceiro', 'The Punisher'], ['luke cage', 'Luke Cage'],
        ['jessica jones', 'Jessica Jones'], ['punho de ferro', 'Iron Fist'],
        ['defensores', 'The Defenders'], ['cavaleiro da lua', 'Moon Knight'], ['elektra', 'Elektra'],
        ['doutor estranho', 'Doctor Strange'], ['motoqueiro fantasma', 'Ghost Rider'],
        ['blade', 'Blade'], ['feiticeira escarlate', 'Scarlet Witch'], 
        ['pantera negra', 'Black Panther'], ['guardioes da galaxia', 'Guardians of the Galaxy'],
         ['capita marvel', 'Captain Marvel'], ['ms marvel', 'Ms. Marvel'],
        ['viuva negra', 'Black Widow'], ['gaviao arqueiro', 'Hawkeye'],
        ['homem formiga', 'Ant-Man'],  
        ['nick fury', 'Nick Fury'], ['inumanos', 'Inhumans'], ['eternos', 'Eternals'],
        
         ['marvel team up', 'Marvel Team-Up'],
        ['marvel two in one', 'Marvel Two-in-One'], ['what if', 'What If'], 
        ['marvel zombies', 'Marvel Zombies'], ['zumbis marvel', 'Marvel Zombies'],
        
      ];
      // Sagas: nome PT, nome original e apelidos -> entrada principal da saga.
      for (const saga of SAGAS) {
        MANUAL_MAP.push([normalize(saga.name), saga.original, saga.year]);
        MANUAL_MAP.push([normalize(saga.original), saga.original, saga.year]);
        for (const alias of saga.aliases) MANUAL_MAP.push([normalize(alias), saga.original, saga.year]);
      }
      MANUAL_MAP.sort((a, b) => b[0].length - a[0].length);
      const manualMatch = (normalizedPath, fileYear) => {
        for (const [pattern, targetTitle, targetYear] of MANUAL_MAP) {
          if (!pattern || !` ${normalizedPath} `.includes(` ${pattern} `)) continue;
          const target = normalize(targetTitle).replace(/^the /, '');
          const candidates = catalog.filter((entry) => {
            const title = normalize(entry.comic.title).replace(/^the /, '');
            return title === target || title.startsWith(`${target} `) || title.startsWith(`${target}:`);
          });
          if (!candidates.length) continue;
          candidates.sort((a, b) => {
            const exact = (entry) => (normalize(entry.comic.title).replace(/^the /, '') === target ? 0 : 1);
            const yearDiff = (entry) => {
              const ref = targetYear || fileYear;
              return ref && entry.comic.year ? Math.abs(entry.comic.year - ref) : 999;
            };
            return exact(a) - exact(b) || yearDiff(a) - yearDiff(b);
          });
          return candidates[0].comic;
        }
        return null;
      };
      const withAliases = (text) => {
        let out = normalize(text);
        for (const [pt, en] of PT_ALIASES) {
          if (` ${out} `.includes(` ${pt} `)) out += ` ${en}`;
        }
        return out;
      };
      for (const file of files) {
        const segments = (file.path || file.name).replace(/\.[^.]+$/, '').split('/');
        // Segmentos mais profundos (pasta da série + nome do arquivo) mandam;
        // pastas-mãe genéricas ([1963 - 2013] - X-Men) pesam pouco.
        const segmentTokens = segments.map((segment, i) => ({
          tokens: new Set(withAliases(segment).split(' ')),
          text: withAliases(segment),
          weight: i === segments.length - 1 ? 6 : i === segments.length - 2 ? 3 : 1,
        }));
        const yearsInPath = [...(file.path || file.name).matchAll(/\b(19\d\d|20\d\d)\b/g)].map((m) => Number(m[1]));
        const fileYear = yearsInPath.length ? yearsInPath[yearsInPath.length - 1] : null;
        let best = null;
        for (const entry of catalog) {
          const titleSets = [entry.tokens, entry.brTokens].filter((tokens) => tokens.length);
          let bestScore = 0;
          let bestMatched = 0;
          for (const tokens of titleSets) {
            for (const segment of segmentTokens) {
              const matched = tokens.filter((w) => segment.tokens.has(w)).length;
              const coverage = matched / tokens.length;
              const exact = segment.text === tokens.join(' ') ? 0.35 : 0;
              const score = (coverage + exact) * segment.weight;
              if (score > bestScore) { bestScore = score; bestMatched = matched; }
            }
          }
          const needed = Math.min(2, Math.min(...titleSets.map((tokens) => tokens.length)));
          if (bestScore < 2.2 || bestMatched < needed) continue;
          // Título mais específico ganha do genérico (Mighty Avengers >
          // Avengers); ano da pasta escolhe o volume certo.
          let rank = bestScore * 100 + bestMatched * 6 + entry.tokens.length * 2;
          if (entry.comic.year && yearsInPath.includes(entry.comic.year)) rank += 30;
          else if (fileYear && entry.comic.year && Math.abs(entry.comic.year - fileYear) <= 2) rank += 8;
          if (!best || rank > best.rank) best = { comic: entry.comic, rank };
        }
        // Mapa manual só quando nenhum título específico casou bem, e só
        // olhando os segmentos profundos (saga/série), não a pasta-mãe.
        if (!best || best.rank < 260) {
          const deepPath = segments.map(withAliases).join(' ');
          const manual = manualMatch(deepPath, fileYear);
          if (manual) best = { comic: manual, rank: 1000 };
        }
        const numbers = (file.name.replace(/\.[^.]+$/, '').match(/\d+/g) || []).map(Number);
        const nonYear = numbers.filter((n) => n < 1939 || n > 2099);
        let episode = nonYear.length ? nonYear[0] : NaN;
        if (Number.isNaN(episode) && numbers.length && /anual|annual/i.test(file.path || file.name)) episode = numbers[0];
        if (Number.isNaN(episode) && best) episode = 1;
        if (episode > 1200) episode = 1;
        if (!best || Number.isNaN(episode) || episode > 2099) {
          if (!best) noTitle += 1; else noEpisode += 1;
          unmatched.push(file.path || file.name);
          continue;
        }
        links[episodeKey(best.comic.id, episode)] = { id: file.id, name: file.name };
        matchedComics.add(best.comic.id);
        linked += 1;
      }
      try { localStorage.setItem('comicindex:unmatched', JSON.stringify(unmatched)); } catch { /* lista grande demais */ }
      saveDriveLinks(links);
      saveCloudComicIds(matchedComics);
      localStorage.setItem('comicindex:cloud-synced', '1');
      onSynced?.(matchedComics);
      setFeedback(
        `${files.length} arquivo(s) na pasta · ${linked} episódio(s) vinculado(s) em ${matchedComics.size} quadrinho(s) — eles ganharam a tag "☁ Disponível no ComicIndex".`
        + (unmatched.length ? ` Sem casamento: ${unmatched.length} (${noTitle} sem título parecido, ${noEpisode} sem número de episódio). Baixa o relatório aqui embaixo e manda pro Edward. Exemplos: ${unmatched.slice(0, 3).join(', ')}…` : ''),
      );
    } catch (err) {
      setFeedback(String(err?.message || err));
    } finally {
      cloudSyncState.running = false;
      setBusy(false);
    }
  };

  return (
    <section className="cloud-sync">
      <div className="cloud-head">
        <strong>☁ Minha nuvem</strong>
        <span>
          {cloudCount
            ? `${cloudCount} quadrinho(s) da tua pasta já estão com a tag "Disponível no ComicIndex".`
            : 'Vincula tua pasta do Google Drive de uma vez: o site casa cada arquivo com o quadrinho e o episódio, automaticamente.'}
        </span>
        <button type="button" className="btn-ghost" onClick={() => setOpen(!open)}>
          {open ? 'Fechar' : cloudCount ? 'Atualizar vínculo' : 'Vincular minha pasta'}
        </button>
      </div>
      {open && (
        <div className="cloud-setup">
          <div className="cloud-client-row">
            <input
              type="text"
              placeholder="Link da pasta: drive.google.com/drive/folders/..."
              value={folderInput}
              onChange={(e) => setFolderInput(e.target.value)}
              aria-label="Link da pasta do Google Drive"
            />
          </div>
          <div className="cloud-client-row">
            <input
              type="text"
              placeholder="Client ID (xxxx.apps.googleusercontent.com) — uma vez só"
              value={clientIdInput}
              onChange={(e) => setClientIdInput(e.target.value)}
              aria-label="Client ID do Google Cloud"
            />
            <button type="button" className="btn-primary" onClick={sync} disabled={busy}>
              {busy ? 'Vinculando…' : 'Conectar e vincular tudo'}
            </button>
          </div>
          <p className="episode-meta">
            O link da pasta e os vínculos ficam só neste navegador, na tua conta — nada é publicado
            no site nem no código. Pra criar o Client ID grátis (uma vez):{' '}
            <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">Google Cloud Console</a>
            {' '}→ ativar a Google Drive API → ID do cliente OAuth (Aplicativo da Web) com a origem
            <code> {window.location.origin}</code> → em <em>Tela de consentimento OAuth</em>, adiciona
            teu e-mail em <strong>Usuários de teste</strong> (sem isso dá erro 403 "app em fase de testes").
            Permissão pedida: somente leitura do teu Drive.
          </p>
          <div className="cloud-client-row">
            <button type="button" className="btn-ghost" onClick={exportLink}>Exportar vínculo (pra outro aparelho/pessoa)</button>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                const list = JSON.parse(localStorage.getItem('comicindex:unmatched') || '[]');
                if (!list.length) { setFeedback('Nenhum arquivo sem casamento guardado — sincroniza primeiro.'); return; }
                const blob = new Blob([list.join('\n')], { type: 'text/plain' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url; a.download = 'comicindex-sem-casamento.txt'; a.click();
                URL.revokeObjectURL(url);
                setFeedback(`Relatório com ${list.length} arquivo(s) sem casamento baixado — manda ele pro Edward que ele ajusta o casamento.`);
              }}
            >
              Baixar relatório sem casamento
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                localStorage.removeItem('comicindex:drive-files');
                localStorage.removeItem('comicindex:cloud-comics');
                localStorage.removeItem('comicindex:cloud-synced');
                localStorage.removeItem('comicindex:drive-folder');
                sessionStorage.removeItem('comicindex:drive-token');
                onSynced?.(new Set());
                setFeedback('Vínculos apagados deste navegador. Os arquivos continuam no teu Drive; é só sincronizar de novo quando quiser.');
              }}
            >
              Apagar vínculos deste navegador
            </button>
            <label className="btn-ghost file-label">
              Importar vínculo
              <input type="file" accept="application/json,.json" hidden onChange={(e) => importLink(e.target.files)} />
            </label>
          </div>
          {feedback && <p className="share-feedback">{feedback}</p>}
        </div>
      )}
      {!open && feedback && <p className="share-feedback">{feedback}</p>}
    </section>
  );
}

function Hero({ featured, onOpen, onRead }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused || featured.length < 2) return undefined;
    const timer = setInterval(() => setIndex((i) => (i + 1) % featured.length), 7000);
    return () => clearInterval(timer);
  }, [paused, featured.length]);

  if (!featured.length) return null;
  const comic = featured[index % featured.length];
  const saga = SAGAS.find((s) => comic.sagas.includes(s.name));

  return (
    <section
      className="hero"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="hero-backdrop" key={comic.id}>
        <img src={coverSrc(comic, 1600)} alt="" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
      </div>
      <div className="hero-gradient" aria-hidden="true" />
      <img className="hero-poster" key={`poster-${comic.id}`} src={coverSrc(comic, 800)} alt="" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
      <div className="hero-content" key={`content-${comic.id}`}>
        <p className="hero-kicker">{saga ? `Saga · ${saga.year}` : 'Marvel Comics'}</p>
        <h1>{saga ? saga.name : comic.title}</h1>
        <p className="hero-meta">
          {comic.title}
          {comic.year ? ` · ${comic.year}` : ''}
          {comic.brTitle ? ` · ${comic.brTitle}` : ''}
          {comic.progress ? ` · ${comic.progress}` : ''}
        </p>
        {saga?.blurb && <p className="hero-blurb">{saga.blurb}</p>}
        <div className="hero-actions">
          <button type="button" className="btn-primary big" onClick={() => onRead(comic)}>▶ Ler aqui</button>
          <button type="button" className="btn-ghost big" onClick={() => onOpen(comic)}>Detalhes</button>
        </div>
      </div>
      <div className="hero-dots" role="tablist" aria-label="Destaques">
        {featured.map((item, i) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={i === index}
            aria-label={item.title}
            className={i === index ? 'dot active' : 'dot'}
            onClick={() => setIndex(i)}
          />
        ))}
      </div>
    </section>
  );
}


const EPISODES_PER_SEASON = 12;
export const episodeKey = (comicId, n) => `${comicId}#ep${String(n).padStart(3, '0')}`;
const pad3 = (n) => String(n).padStart(3, '0');

function Episodes({ comic, savedIds, onReadEpisode, onLibraryChange }) {
  const progressMatch = /^(\d+)\s*\/\s*(\d+)$/.exec(comic.progress || '');
  const available = progressMatch ? Number(progressMatch[1]) : null;
  const totalKnown = progressMatch ? Number(progressMatch[2]) : null;
  const storageKey = `comicindex:episodes:${comic.id}`;
  const [count, setCount] = useState(() => {
    const saved = Number(localStorage.getItem(storageKey));
    if (saved > 0) return saved;
    return available || totalKnown || 12;
  });
  const [season, setSeason] = useState(1);
  const [bulkFeedback, setBulkFeedback] = useState('');
  const [driveLinks, setDriveLinks] = useState(() => loadDriveLinks());
  const [clientIdInput, setClientIdInput] = useState(() => getDriveClientId());
  const [showCloudSetup, setShowCloudSetup] = useState(() => !getDriveClientId());
  const [cloudBusy, setCloudBusy] = useState(false);
  const linkedCount = Object.keys(driveLinks).filter((k) => k.startsWith(`${comic.id}#ep`)).length;
  // Série longa da coleção dele: a lista de episódios cresce sozinha até o
  // maior episódio vinculado na nuvem (ex.: X-Men com 400+ arquivos).
  const linkedMax = Object.keys(driveLinks)
    .filter((k) => k.startsWith(`${comic.id}#ep`))
    .reduce((max, k) => Math.max(max, Number(k.split('#ep')[1]) || 0), 0);
  const effectiveCount = Math.max(count, Math.min(linkedMax, 2099));

  const linkFromCloud = async () => {
    setCloudBusy(true);
    setBulkFeedback('');
    try {
      if (clientIdInput.trim()) setDriveClientId(clientIdInput);
      await connectDrive();
      const stop = new Set(['the', 'a', 'o', 'de', 'da', 'do', 'e', 'vs', 'vol', 'volume']);
      const wordsOf = (text) => normalize(text || '').split(' ').filter((w) => w.length > 2 && !stop.has(w)).slice(0, 3);
      // Busca pelo título original, pelo título no Brasil e pelo nome PT da
      // saga (ex.: Secret Invasion também é "Invasão Secreta" na pasta dele).
      const sagaNames = SAGAS.filter((s) => comic.sagas?.includes(s.name)).map((s) => s.name);
      const queries = [wordsOf(comic.title), wordsOf(comic.brTitle), ...sagaNames.map(wordsOf)]
        .filter((words) => words.length);
      const seen = new Set();
      const files = [];
      for (const words of queries) {
        // eslint-disable-next-line no-await-in-loop
        for (const file of await searchDriveComics(words)) {
          if (!seen.has(file.id)) { seen.add(file.id); files.push(file); }
        }
      }
      if (!files.length) {
        setBulkFeedback(`Não achei arquivos de "${comic.title}"${comic.brTitle ? ` / "${comic.brTitle}"` : ''} (.cbz/.cbr/.zip/.pdf) no teu Drive. Confere se o nome do arquivo tem o título da série.`);
        return;
      }
      const next = { ...loadDriveLinks() };
      let linked = 0;
      let highest = count;
      for (const file of files) {
        if (manual && (!best || best.rank < 80)) best = { comic: manual, rank: 1000 };
        const numbers = (file.name.replace(/\.[^.]+$/, '').match(/\d+/g) || []).map(Number);
        const nonYear = numbers.filter((n) => n < 1939 || n > 2099);
        let episode = nonYear.length ? nonYear[0] : (numbers.length ? numbers[0] : 1);
        if (episode > 2099) continue;
        next[episodeKey(comic.id, episode)] = { id: file.id, name: file.name };
        linked += 1;
        highest = Math.max(highest, episode);
      }
      saveDriveLinks(next);
      setDriveLinks(next);
      if (highest > count) setCount(highest);
      setShowCloudSetup(false);
      setBulkFeedback(linked
        ? `${linked} episódio(s) ligado(s) ao teu Drive. Os arquivos ficam na nuvem; o leitor baixa só o episódio aberto, sem guardar no aparelho.`
        : 'Achei arquivos no teu Drive, mas não reconheci o número do episódio no nome deles.');
    } catch (err) {
      setBulkFeedback(String(err?.message || err));
    } finally {
      setCloudBusy(false);
    }
  };

  const attachBulk = async (fileList) => {
    const files = [...(fileList || [])].filter((f) => /\.(cbz|cbr|zip|pdf)$/i.test(f.name));
    if (!files.length) { setBulkFeedback('Nenhum .cbz/.zip/.pdf selecionado.'); return; }
    let attached = 0;
    const skipped = [];
    let highest = count;
    for (const file of files) {
      const numbers = file.name.replace(/\.[^.]+$/, '').match(/\d+/g) || [];
      const episode = numbers.length ? Number(numbers[numbers.length - 1]) : NaN;
      if (!episode || episode > 999 || (numbers.length === 1 && episode >= 1939)) {
        skipped.push(file.name);
        continue;
      }
      // eslint-disable-next-line no-await-in-loop
      await saveComicFile(episodeKey(comic.id, episode), file).catch(() => null);
      attached += 1;
      highest = Math.max(highest, episode);
    }
    if (highest > count) setCount(highest);
    onLibraryChange?.();
    setBulkFeedback(
      `${attached} episódio(s) anexado(s) pelo número no nome do arquivo.`
      + (skipped.length ? ` Não reconheci o número em: ${skipped.join(', ')}.` : ''),
    );
  };

  useEffect(() => { localStorage.setItem(storageKey, String(count)); }, [count, storageKey]);
  useEffect(() => { setSeason(1); }, [comic.id]);

  const seasonNames = [];
  Object.keys(driveLinks)
    .filter((k) => k.startsWith(`${comic.id}#ep`))
    .sort((a, b) => Number(a.split('#ep')[1]) - Number(b.split('#ep')[1]))
    .forEach((k) => {
      const name = driveLinks[k]?.season;
      if (name && !seasonNames.includes(name)) seasonNames.push(name);
    });
  const seasons = seasonNames.length || Math.max(1, Math.ceil(effectiveCount / EPISODES_PER_SEASON));
  const currentSeason = Math.min(season, seasons);
  const start = (currentSeason - 1) * EPISODES_PER_SEASON + 1;
  const end = Math.min(effectiveCount, currentSeason * EPISODES_PER_SEASON);
  const episodes = seasonNames.length
    ? Object.keys(driveLinks)
        .filter((k) => k.startsWith(`${comic.id}#ep`) && driveLinks[k]?.season === seasonNames[currentSeason - 1])
        .map((k) => Number(k.split('#ep')[1]))
        .sort((a, b) => a - b)
    : Array.from({ length: Math.max(0, end - start + 1) }, (_, i) => start + i);
  const inLibrary = episodes.filter((n) => savedIds.has(episodeKey(comic.id, n))).length;

  return (
    <section className="episodes">
      <header className="row-head">
        <h2>Episódios</h2>
        <span className="row-subtitle">
          {effectiveCount} {effectiveCount === 1 ? 'episódio' : 'episódios'}
          {totalKnown ? ` · ${available}/${totalKnown} no Timeline` : comic.status === 'complete' ? ' · completo no Timeline' : ''}
          {inLibrary ? ` · ${inLibrary} na tua biblioteca` : ''}
        </span>
        <span className="episode-count-controls">
          <button type="button" className="reader-btn" onClick={() => setCount(Math.max(1, count - 1))} aria-label="Remover um episódio">−</button>
          <button type="button" className="reader-btn" onClick={() => setCount(count + 1)}>+ episódio</button>
          <label className="reader-btn file-label">
            Anexar vários de uma vez
            <input type="file" accept=".cbz,.cbr,.zip,.pdf" multiple hidden onChange={(e) => attachBulk(e.target.files)} />
          </label>
        </span>
      </header>

      <div className="cloud-panel">
        <div className="cloud-head">
          <strong>☁ Minha nuvem (Google Drive)</strong>
          <span>
            {linkedCount
              ? `${linkedCount} episódio(s) ligado(s) — arquivo fica na nuvem, nada guardado no aparelho.`
              : 'Liga os episódios aos arquivos do teu Drive e lê sem guardar nada no aparelho.'}
          </span>
          <button type="button" className="btn-primary" onClick={linkFromCloud} disabled={cloudBusy}>
            {cloudBusy ? 'Conectando…' : linkedCount ? 'Atualizar do meu Drive' : 'Conectar e ligar episódios'}
          </button>
          <button type="button" className="reader-btn" onClick={() => setShowCloudSetup(!showCloudSetup)}>
            {showCloudSetup ? 'Esconder configuração' : 'Configuração'}
          </button>
        </div>
        {showCloudSetup && (
          <div className="cloud-setup">
            <p>
              Uma vez só, grátis: no <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">Google Cloud Console</a>,
              cria um projeto, ativa a <strong>Google Drive API</strong> e cria uma credencial
              <strong> ID do cliente OAuth → Aplicativo da Web</strong>, com a origem autorizada
              <code> {window.location.origin}</code>. Cola o Client ID aqui.
              <strong> Importante:</strong> em <em>APIs e serviços → Tela de consentimento OAuth</em>,
              adiciona o teu e-mail em <strong>Usuários de teste</strong> — sem isso o Google bloqueia
              o login com "acesso bloqueado / app em fase de testes" (erro 403).
            </p>
            <div className="cloud-client-row">
              <input
                type="text"
                placeholder="xxxx.apps.googleusercontent.com"
                value={clientIdInput}
                onChange={(e) => setClientIdInput(e.target.value)}
                aria-label="Client ID do Google Cloud"
              />
              <button
                type="button"
                className="btn-ghost"
                onClick={() => { setDriveClientId(clientIdInput); setBulkFeedback('Client ID salvo neste navegador. Agora toca em "Conectar e ligar episódios".'); }}
              >
                Salvar
              </button>
            </div>
            <p className="episode-meta">
              O login é na tua conta, com permissão só de leitura. O ComicIndex guarda apenas o ID
              de cada arquivo ligado ao episódio — o arquivo mesmo nunca sai do teu Drive nem fica no aparelho.
            </p>
          </div>
        )}
      </div>

      <div className="season-tabs" role="tablist" aria-label="Temporadas">
        {Array.from({ length: seasons }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="button"
            role="tab"
            aria-selected={n === currentSeason}
            className={n === currentSeason ? 'season-tab active' : 'season-tab'}
            onClick={() => setSeason(n)}
          >
            {seasonNames[n - 1] || `Temporada ${n}`}
          </button>
        ))}
      </div>

      <div className="episode-list">
        {episodes.map((n) => {
          const inCloud = Boolean(driveLinks[episodeKey(comic.id, n)]);
          const offline = savedIds.has(episodeKey(comic.id, n));
          const saved = offline || inCloud;
          return (
            <article key={n} className="episode">
              <button
                type="button"
                className="episode-thumb"
                onClick={() => onReadEpisode(comic, n)}
                aria-label={`Ler episódio ${pad3(n)} de ${comic.title}`}
              >
                {coverSrc(comic, 800)
                  ? <img src={coverSrc(comic, 800)} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                  : <span className="tile-fallback">{pad3(n)}</span>}
                <span className="episode-play" aria-hidden="true">▶</span>
              </button>
              <div className="episode-info">
                <p className="episode-number">T{currentSeason}:E{n}</p>
                <h3>Episódio {pad3(n)}</h3>
                <p className="episode-meta">
                  {comic.title} #{n}
                  {inCloud
                    ? ' · na tua nuvem — abre direto do Drive, sem guardar no aparelho'
                    : saved
                      ? ' · na tua biblioteca — abre direto no leitor'
                      : ' · liga no teu Drive acima ou solta o arquivo desse episódio aqui'}
                </p>
              </div>
              <div className="episode-actions">
                <button type="button" className={saved ? 'btn-primary' : 'btn-ghost'} onClick={() => onReadEpisode(comic, n)}>
                  ▶ {saved ? 'Continuar' : 'Ler aqui'}
                </button>
                {inCloud && (offline
                  ? <span className="btn-ghost offline-done">⬇ No aparelho</span>
                  : (
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={async (e) => {
                        const btn = e.currentTarget;
                        btn.disabled = true; btn.textContent = 'Baixando…';
                        try {
                          const file = await downloadDriveFile(driveLinks[episodeKey(comic.id, n)]);
                          await saveComicFile(episodeKey(comic.id, n), file);
                          onLibraryChange?.();
                          setBulkFeedback(`Episódio ${pad3(n)} baixado — fica salvo no aparelho pra ler offline.`);
                        } catch {
                          btn.disabled = false; btn.textContent = '⬇ Baixar offline';
                          setBulkFeedback('Não consegui baixar esse episódio agora. Tenta de novo.');
                        }
                      }}
                    >
                      ⬇ Baixar offline
                    </button>
                  ))}
                <a className="btn-ghost" href={comic.url} target="_blank" rel="noreferrer">No Timeline ↗</a>
              </div>
            </article>
          );
        })}
      </div>
      {bulkFeedback && <p className="share-feedback">{bulkFeedback}</p>}
      <p className="detail-note">
        Cada episódio guarda o próprio arquivo no teu navegador: anexou uma vez, das próximas o
        “Continuar” abre direto no visualizador, na página onde parou. Ajusta a quantidade com
        “+ episódio” se a série tiver mais edições do que o índice mostra.
      </p>
    </section>
  );
}

function Detail({ comic, related, onBack, onOpen, onRead, onReadEpisode, saved, savedIds, inList, onToggleList, onLibraryChange, inCloud, cloudSynced }) {
  const saga = SAGAS.find((s) => comic.sagas.includes(s.name));
  const [shared, setShared] = useState('');
  const share = async () => {
    const url = `${window.location.origin}${comicPath(comic)}`;
    const payload = { title: `${comic.title} — ComicIndex`, text: `${comic.title}${comic.year ? ` (${comic.year})` : ''} no ComicIndex`, url };
    try {
      if (navigator.share) { await navigator.share(payload); return; }
      throw new Error('sem share');
    } catch (err) {
      if (err?.name === 'AbortError') return;
      try {
        await navigator.clipboard.writeText(url);
        setShared('Link copiado!');
      } catch {
        setShared(url);
      }
      setTimeout(() => setShared(''), 3500);
    }
  };
  useEffect(() => { window.scrollTo({ top: 0 }); }, [comic.id]);
  return (
    <div className="detail">
      <div className="detail-backdrop">
        <img src={coverSrc(comic, 1600)} alt="" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
        <div className="hero-gradient" aria-hidden="true" />
      </div>
      <div className="detail-inner">
        <button type="button" className="btn-ghost" onClick={onBack}>← Voltar</button>
        <div className="detail-main">
          {coverSrc(comic, 1600)
            ? <img className="detail-poster" src={coverSrc(comic, 1600)} alt={`Capa de ${comic.title}`} referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
            : <div className="detail-poster tile-fallback">{comic.title.slice(0, 2).toUpperCase()}</div>}
          <div className="detail-info">
            <p className="hero-kicker">{comic.franchise}{saga ? ` · ${saga.name}` : ''}</p>
            {inCloud
              ? <p><span className="detail-tag cloud">☁ Disponível no ComicIndex</span></p>
              : cloudSynced
                ? <p><span className="detail-tag timeline">Timeline</span></p>
                : null}
            <h1>{comic.title}</h1>
            {comic.brTitle && <p className="detail-br">No Brasil: <strong>{comic.brTitle}</strong></p>}
            <p className="hero-meta">
              {comic.year ? `Lançamento ${comic.yearApprox ? 'por volta de ' : ''}${comic.year}` : 'Sem ano no índice'}
              {` · ${comic.era.name} (${comic.era.range})`}
              {comic.progress ? ` · ${comic.progress} no Timeline` : ''}
            </p>
            {saga?.blurb && <p className="hero-blurb">{saga.blurb}</p>}
            <div className="hero-actions">
              <button type="button" className="btn-primary big" onClick={() => onRead(comic)}>
                ▶ Ler aqui
              </button>
              <button type="button" className="btn-ghost big" onClick={() => onToggleList(comic.id)}>
                {inList ? '✓ Na minha lista' : '+ Minha lista'}
              </button>
              <button type="button" className="btn-ghost big" onClick={share}>
                ⤴ Compartilhar
              </button>
              {shared && <span className="share-feedback">{shared}</span>}
            </div>
            <p className="detail-note">
              {inCloud
                ? 'Tá na tua nuvem: o “Ler aqui” abre direto no leitor, baixando o episódio do teu Drive sem guardar nada no aparelho.'
                : saved
                  ? 'O “Ler aqui” abre o arquivo que você guardou neste navegador, direto no leitor.'
                  : 'O “Ler aqui” confere tua nuvem e tua biblioteca: se não tiver o arquivo, abre o post no Timeline, onde fica o link de leitura dele.'}
            </p>
          </div>
        </div>
        <Episodes comic={comic} savedIds={savedIds} onReadEpisode={onReadEpisode} onLibraryChange={onLibraryChange} />
        {related.length > 0 && (
          <Row
            title="Mais como este"
            comics={related}
            onOpen={onOpen}
            savedIds={new Set()}
            myList={new Set()}
          />
        )}
      </div>
    </div>
  );
}

export default function App() {
  const [state, setState] = useState({ loading: true, comics: [], source: '', updatedAt: '', error: '' });
  const [view, setView] = useState('inicio');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [decade, setDecade] = useState('all');
  const [franchise, setFranchise] = useState('all');
  const [sort, setSort] = useState('ano-asc');
  const [selected, setSelected] = useState(null);
  const [reading, setReading] = useState(null);
  const [savedIds, setSavedIds] = useState(new Set());
  const [cloudIds, setCloudIds] = useState(() => loadCloudComicIds());
  useEffect(() => {
    loadDefaultLink().then((ids) => { if (ids) setCloudIds(ids); });
  }, []);
  const [cloudSynced, setCloudSynced] = useState(() => localStorage.getItem('comicindex:cloud-synced') === '1' || loadCloudComicIds().size > 0);
  const [myList, setMyList] = useState(() => loadMyList());
  const [scrolled, setScrolled] = useState(false);

  const load = () => {
    setState((s) => ({ ...s, loading: true, error: '' }));
    loadCatalog()
      .then(async ({ comics, source, updatedAt }) => {
        const entries = await loadCollection();
        if (!entries.length) { setState({ loading: false, comics, source, updatedAt, error: '' }); return; }
        const extra = enrich(entries.map(({ episodes, folder, ...entry }) => entry));
        const links = { ...loadDriveLinks() };
        const ids = new Set(loadCloudComicIds());
        entries.forEach((entry) => {
          ids.add(entry.id);
          Object.entries(entry.episodes || {}).forEach(([ep, file]) => {
            links[episodeKey(entry.id, Number(ep))] = file;
          });
        });
        saveDriveLinks(links);
        saveCloudComicIds(ids);
        localStorage.setItem('comicindex:cloud-synced', '1');
        setCloudIds(ids);
        setCloudSynced(true);
        setState({ loading: false, comics: [...comics, ...extra], source, updatedAt, error: '' });
      })
      .catch((error) => setState({ loading: false, comics: [], source: '', updatedAt: '', error: String(error?.message || error) }));
  };

  useEffect(load, []);
  useEffect(() => { listSavedComicIds().then(setSavedIds); }, []);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const refreshLibrary = () => listSavedComicIds().then(setSavedIds);

  const toggleList = (id) => {
    setMyList((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      saveMyList(next);
      return next;
    });
  };

  const franchises = useMemo(() => {
    const counts = new Map();
    for (const comic of state.comics) counts.set(comic.franchise, (counts.get(comic.franchise) || 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [state.comics]);

  const featured = useMemo(() => {
    // Destaque dinâmico: sagas hypadas, embaralhadas com semente do dia —
    // todo dia o hero acorda com outra seleção, sem repetir a de ontem.
    const hyped = [
      'Civil War', 'Secret Wars', 'House of M', 'Infinity Gauntlet', 'Age of Apocalypse',
      'Avengers Vs. X-Men', 'Secret Invasion', 'Fear Itself', 'Dark Phoenix Saga',
      'Days of Future Past', 'Infinity', 'Secret Empire', 'War of the Realms',
      'King in Black', 'World War Hulk', 'Planet Hulk', 'Siege', 'Dark Reign',
      'Original Sin', 'Axis', 'Empyre', 'Judgment Day', 'Blood Hunt',
      'Infinity War', 'Infinity Crusade', 'Annihilation', 'Civil War II',
      'Avengers Disassembled', "Avengers: The Children's Crusade", 'Fear Itself',
      'Ultimate Spider-Man', 'The Amazing Spider-Man', 'Uncanny X-Men', 'Avengers',
      'Fantastic Four', 'Daredevil', 'Wolverine', 'Deadpool', 'Venom',
      'Black Panther', 'Doctor Strange', 'Thor', 'Iron Man', 'Captain America',
    ];
    const found = [];
    for (const name of hyped) {
      const comic = state.comics.find((c) => c.cover && normalize(c.title) === normalize(name));
      if (comic && !found.some((f) => f.id === comic.id)) found.push(comic);
    }
    const day = Math.floor(Date.now() / 86400000);
    let seed = day * 2654435761 % 4294967296;
    const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    const shuffled = [...found];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled.slice(0, 6);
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
      const aliases = [
        ['what if', 'o que aconteceria se'], ['black widow', 'viuva negra'],
        ['spider man', 'homem aranha'], ['avengers', 'vingadores'],
        ['fantastic four', 'quarteto fantastico'], ['captain america', 'capitao america'],
        ['iron man', 'homem de ferro'], ['doctor strange', 'doutor estranho'],
        ['black panther', 'pantera negra'], ['hawkeye', 'gaviao arqueiro'],
        ['daredevil', 'demolidor'], ['guardians of the galaxy', 'guardioes da galaxia'],
        ['secret wars', 'guerras secretas'], ['civil war', 'guerra civil'],
        ['house of m', 'dinastia m'], ['secret invasion', 'invasao secreta'],
        ['fear itself', 'proprio medo'], ['dark reign', 'reinado sombrio'],
        ['world war hulk', 'guerra mundial hulk'], ['age of apocalypse', 'era do apocalipse'],
        ['infinity gauntlet', 'manopla do infinito'], ['dark phoenix', 'fenix negra'],
        ['new mutants', 'novos mutantes'], ['uncanny x men', 'fabulosos x men'],
        ['mighty avengers', 'poderosos vingadores'], ['new avengers', 'novos vingadores'],
        ['young avengers', 'jovens vingadores'], ['secret avengers', 'vingadores secretos'],
        ['dark avengers', 'vingadores sombrios'], ['inhumans', 'inumanos'],
        ['eternals', 'eternos'], ['mutant x', 'mutante x'], ['secret warriors', 'guerreiros secretos'],
      ];
      let extra = '';
      const base = normalize(`${comic.title} ${comic.brTitle || ''}`);
      for (const [en, pt] of aliases) {
        if (base.includes(en)) extra += ` ${pt}`;
        if (base.includes(pt)) extra += ` ${en}`;
      }
      const haystack = normalize(`${comic.title} ${comic.brTitle || ''} ${comic.franchise} ${comic.sagas.join(' ')} ${comic.year || ''}`) + extra;
      return q.split(' ').every((word) => haystack.includes(word));
    });
  }, [state.comics, query, status, decade, franchise]);

  const rows = useMemo(() => {
    const searching = Boolean(query) || status !== 'all' || decade !== 'all' || franchise !== 'all';
    if (searching) {
      const ordered = sortComics(filtered, sort);
      // Na pesquisa, quem tá Disponível no ComicIndex vem primeiro.
      const comics = query
        ? [...ordered.filter((c) => cloudIds.has(c.id)), ...ordered.filter((c) => !cloudIds.has(c.id))]
        : ordered;
      return [{ key: 'busca', title: 'Resultados', comics, wide: true, grid: true }];
    }
    if (view === 'inicio') {
      const complete = sortComics(state.comics.filter((c) => c.status === 'complete' && c.cover), 'ano-desc').slice(0, 40);
      const classics = sortComics(state.comics.filter((c) => c.year && c.year < 1990 && c.cover), 'ano-asc');
      const sagaRows = SAGAS
        .map((saga) => ({
          key: `saga-${saga.name}`,
          title: saga.name,
          subtitle: `${saga.original} · ${saga.year}`,
          blurb: saga.blurb,
          comics: sortComics(state.comics.filter((c) => c.sagas.includes(saga.name)), 'ano-asc'),
        }))
        .filter((row) => row.comics.length >= 3)
        .slice(-8)
        .reverse();
      const franchiseRows = franchises.slice(0, 5).map(([name]) => ({
        key: `fr-${name}`,
        title: name,
        comics: sortComics(state.comics.filter((c) => c.franchise === name), 'ano-asc'),
      }));
      return [
        ...(() => {
          const progress = loadAllProgress().sort((a, b) => b.at - a.at);
          const seen = new Set();
          const reading = [];
          for (const entry of progress) {
            const id = entry.id.split('#ep')[0];
            if (seen.has(id)) continue;
            seen.add(id);
            const comic = state.comics.find((c) => c.id === id);
            if (comic) reading.push(comic);
          }
          const library = state.comics.filter((c) => savedIds.has(c.id) && !seen.has(c.id));
          const comics = [...reading, ...library];
          return comics.length ? [{ key: 'biblioteca', title: 'Continuar lendo', subtitle: 'de onde tu parou', comics, wide: true }] : [];
        })(),
        ...(() => {
          const mcuTitles = ['Civil War','Infinity Gauntlet','Infinity War','Secret Invasion','Thor: Ragnarok','Ragnarok','Planet Hulk','World War Hulk','Age of Ultron','Avengers: Age of Ultron','Ant-Man','Doctor Strange','Black Panther','Captain Marvel','Guardians of the Galaxy','Eternals','Shang-Chi','WandaVision','House of M','Fear Itself','Secret Wars','Kang','Loki','Hawkeye','Ms. Marvel','Moon Knight','She-Hulk','Iron Man','Captain America','Thor','The Incredible Hulk','Avengers','Black Widow','Spider-Man: Homecoming','Far From Home','No Way Home','Multiverse of Madness','Love and Thunder','Wakanda Forever','Quantumania','Secret Empire','Dark Reign','Siege','Winter Soldier','Extremis','Demon in a Bottle','Armor Wars','Infinity','Annihilation','Guardians of the Galaxy Vol. 2','Thor: The Dark World','Age of Apocalypse','Days of Future Past','Dark Phoenix','Deadpool','Wolverine','Logan','Fantastic Four','X-Men','Daredevil','The Punisher','Jessica Jones','Luke Cage','Iron Fist','The Defenders','Blade','Ghost Rider','Venom','Morbius','Kraven'];
          const found = [];
          for (const name of mcuTitles) {
            const comic = state.comics.find((c) => normalize(c.title) === normalize(name) && (c.cover || c.url));
            if (comic && !found.some((f) => f.id === comic.id)) found.push(comic);
          }
          return found.length ? [{ key: 'mcu', title: 'Diretamente do MCU', subtitle: 'sagas e séries que viraram filme ou série', comics: found }] : [];
        })(),
        ...(myList.size ? [{
          key: 'minha-lista',
          title: 'Minha lista',
          comics: state.comics.filter((c) => myList.has(c.id)),
        }] : []),
        { key: 'completos', title: 'Completos no Timeline', comics: complete },
        { key: 'classicos', title: 'Clássicos (antes de 1990)', comics: classics },
        ...sagaRows,
        ...franchiseRows,
      ].filter((row) => row.comics.length);
    }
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
      })).filter((row) => row.comics.length > 0);
    }
    if (view === 'franquias') {
      return franchises.map(([name]) => ({
        key: name,
        title: name,
        comics: sortComics(filtered.filter((c) => c.franchise === name), sort),
      })).filter((row) => row.comics.length);
    }
    if (view === 'continuar-lendo') {
      const progress = loadAllProgress().sort((a, b) => b.at - a.at);
      const byComic = new Map();
      for (const entry of progress) {
        const comicId = entry.id.split('#ep')[0];
        if (!byComic.has(comicId)) byComic.set(comicId, entry);
      }
      const reading = [...byComic.keys()]
        .map((id) => state.comics.find((c) => c.id === id))
        .filter(Boolean)
        .filter((c) => filtered.includes(c));
      const library = state.comics.filter((c) => savedIds.has(c.id) && !byComic.has(c.id) && filtered.includes(c));
      return [{
        key: 'continuar-lendo',
        title: 'Continuar lendo',
        subtitle: 'de onde tu parou, mais recente primeiro',
        comics: [...reading, ...library],
        wide: true,
        emptyNote: 'Nada em andamento ainda — abre um quadrinho, lê um pouco e ele aparece aqui pra continuar depois.',
      }];
    }
    if (view === 'minha-lista') {
      return [{
        key: 'minha-lista',
        title: 'Minha lista',
        comics: sortComics(filtered.filter((c) => myList.has(c.id)), sort),
        emptyNote: 'Nada por aqui ainda — abre um quadrinho e toca em “+ Minha lista”.',
      }];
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
    return eras.map((era) => ({
      key: era.id,
      title: era.name,
      subtitle: era.range,
      blurb: era.blurb,
      comics: sortComics(filtered.filter((c) => c.era.id === era.id), sort),
    })).filter((row) => row.comics.length);
  }, [view, filtered, franchises, sort, query, status, decade, franchise, state.comics, savedIds, myList, cloudIds]);

  const related = useMemo(() => {
    if (!selected) return [];
    return sortComics(
      state.comics.filter((c) => c.id !== selected.id
        && (c.franchise === selected.franchise || c.sagas.some((s) => selected.sagas.includes(s)))),
      'ano-asc',
    ).slice(0, 24);
  }, [selected, state.comics]);

  const navigate = (path, replace = false) => {
    if (window.location.pathname === path) return;
    if (replace) window.history.replaceState(null, '', path);
    else window.history.pushState(null, '', path);
  };
  const openComic = (comic) => { setSelected(comic); navigate(comicPath(comic)); };
  const goView = (id) => { setSelected(null); setView(id); navigate(viewPath(id)); };

  useEffect(() => {
    const applyRoute = () => {
      const { pathname } = window.location;
      const comicMatch = /^\/comic\/(.+)$/.exec(pathname);
      if (comicMatch) {
        if (!state.comics.length) return;
        const slug = decodeURIComponent(comicMatch[1]).replace(/\/$/, '');
        const comic = state.comics.find((c) => c.slug === slug);
        if (comic) { setSelected(comic); return; }
        setSelected(null);
        navigate('/', true);
        return;
      }
      const routeView = VIEWS.find((v) => v.path === pathname);
      setSelected(null);
      setView(routeView ? routeView.id : 'inicio');
    };
    applyRoute();
    window.addEventListener('popstate', applyRoute);
    return () => window.removeEventListener('popstate', applyRoute);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.comics]);

  useEffect(() => {
    document.title = selected
      ? `${selected.title}${selected.year ? ` (${selected.year})` : ''} — ComicIndex`
      : 'ComicIndex — Marvel por sagas e ordem de lançamento';
  }, [selected]);
  const readComic = (comic, episode = null) => setReading({ comic, episode });

  // Botão principal "Ler aqui": confere a nuvem primeiro (primeiro episódio
  // vinculado), depois a biblioteca local; se não tiver em nenhum dos dois,
  // abre o post no Timeline.
  const readSmart = (comic) => {
    const inProgress = loadAllProgress()
      .filter((entry) => entry.id.startsWith(`${comic.id}#ep`))
      .sort((a, b) => b.at - a.at)[0];
    if (inProgress) {
      readComic(comic, Number(inProgress.id.split('#ep')[1]) || null);
      return;
    }
    const links = loadDriveLinks();
    const linkedEpisodes = Object.keys(links)
      .filter((key) => key.startsWith(`${comic.id}#ep`))
      .map((key) => Number(key.split('#ep')[1]))
      .filter(Boolean)
      .sort((a, b) => a - b);
    if (linkedEpisodes.length) { readComic(comic, linkedEpisodes[0]); return; }
    if (savedIds.has(comic.id)) { readComic(comic); return; }
    window.open(comic.url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="app">
      <header className={`topnav${scrolled || selected ? ' solid' : ''}`}>
        <button type="button" className="logo" onClick={() => goView('inicio')}>
          COMIC<span>INDEX</span>
        </button>
        <nav className="topnav-links" aria-label="Seções">
          {VIEWS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={view === item.id && !selected ? 'nav-link active' : 'nav-link'}
              onClick={() => goView(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
        <div className="topnav-search">
          <input
            type="search"
            placeholder="Buscar título, saga, ano…"
            value={query}
            onChange={(e) => { setQuery(e.target.value); if (selected) { setSelected(null); navigate(viewPath(view), true); } }}
            aria-label="Buscar quadrinhos"
          />
        </div>
      </header>

      {selected ? (
        <Detail
          comic={selected}
          related={related}
          onBack={() => goView(view)}
          onOpen={openComic}
          onRead={readSmart}
          onReadEpisode={readComic}
          saved={savedIds.has(selected.id)}
          savedIds={savedIds}
          onLibraryChange={refreshLibrary}
          inCloud={cloudIds.has(selected.id)}
          cloudSynced={cloudSynced}
          inList={myList.has(selected.id)}
          onToggleList={toggleList}
        />
      ) : (
        <>
          {view === 'inicio' && !query && !state.loading && (
            <Hero featured={featured} onOpen={openComic} onRead={readSmart} />
          )}

          <div className={`filters-bar${view === 'inicio' && !query ? ' overlap' : ''}`}>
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
            {!state.loading && !state.error && (
              <span className="result-count">{filtered.length} de {state.comics.length} entradas</span>
            )}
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
                <button type="button" className="btn-primary" onClick={load}>Tentar de novo</button>
              </div>
            )}
            {!state.loading && !state.error && rows.every((r) => !r.comics.length && !r.emptyNote) && (
              <div className="error-box">
                <h2>Nada encontrado</h2>
                <p>Tenta outro termo ou limpa os filtros.</p>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => { setQuery(''); setStatus('all'); setDecade('all'); setFranchise('all'); }}
                >
                  Limpar filtros
                </button>
              </div>
            )}
            {view === 'inicio' && !query && (
              <div className="brand-row" aria-label="Franquias Marvel">
                {[
                  ['MARVEL', 'all', 'marvel'],
                  ['VINGADORES', 'Vingadores', ''],
                  ['X-MEN', 'X-Men & Mutantes', ''],
                  ['HOMEM-ARANHA', 'Homem-Aranha', ''],
                  ['QUARTETO FANTÁSTICO', 'Quarteto Fantástico', ''],
                ].map(([label, value, extra]) => (
                  <button
                    key={label}
                    type="button"
                    className={`brand-tile ${extra}`}
                    onClick={() => { setFranchise(value); goView('franquias'); }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {rows.map((row) => (
              <Row
                key={`${view}-${row.key}`}
                {...row}
                onOpen={openComic}
                savedIds={savedIds}
                myList={myList}
                cloudIds={cloudIds}
                cloudSynced={cloudSynced}
              />
            ))}
            {!state.loading && !state.error && localStorage.getItem('comicindex:admin') === 'victorikaro2004420' && (
              <CloudSync comics={state.comics} onSynced={(ids) => { setCloudIds(ids); setCloudSynced(true); }} />
            )}
          </main>
        </>
      )}

      <nav className="bottom-nav" aria-label="Seções">
        {[
          ['inicio', '⌂', 'Início'],
          ['continuar-lendo', '▶', 'Continuar'],
          ['sagas', '✦', 'Sagas'],
          ['franquias', '▦', 'Franquias'],
          ['minha-lista', '+', 'Minha lista'],
        ].map(([id, icon, label]) => (
          <button
            key={id}
            type="button"
            className={view === id && !selected ? 'bottom-nav-item active' : 'bottom-nav-item'}
            onClick={() => goView(id)}
          >
            <span aria-hidden="true">{icon}</span>
            {label}
          </button>
        ))}
      </nav>
      <footer className="footer">
        <p>
          ComicIndex é um projeto de fã, sem afiliação com a Marvel ou a Disney. Capas, títulos e links
          vêm do <a href="https://timelinecomics.blogspot.com/p/marvel.html" target="_blank" rel="noreferrer">Timeline Comics</a>,
          lidos automaticamente via <code>/api/comics</code>. Os arquivos que você abre no leitor ficam
          só no teu navegador.
          {state.updatedAt && <> Última leitura: {new Date(state.updatedAt).toLocaleString('pt-BR')}.</>}
        </p>
        <p>
          Código aberto em{' '}
          <a href="https://github.com/victorikarocommits/ComicIndex" target="_blank" rel="noreferrer">
            github.com/victorikarocommits/ComicIndex
          </a>
        </p>
      </footer>

      {reading && (
        <Reader
          comic={reading.comic}
          storageId={reading.episode ? episodeKey(reading.comic.id, reading.episode) : reading.comic.id}
          episodeLabel={reading.episode ? `Episódio ${pad3(reading.episode)}` : ''}
          driveFile={loadDriveLinks()[reading.episode ? episodeKey(reading.comic.id, reading.episode) : reading.comic.id] || null}
          onClose={() => setReading(null)}
          onLibraryChange={refreshLibrary}
          nextEpisode={(() => {
            if (!reading.episode) return null;
            const links = loadDriveLinks();
            const prefix = `${reading.comic.id}#ep`;
            const next = Object.keys(links)
              .filter((key) => key.startsWith(prefix))
              .map((key) => Number(key.slice(prefix.length)))
              .filter((ep) => ep > reading.episode)
              .sort((a, b) => a - b)[0];
            return next ? { episode: next, onClick: () => setReading({ comic: reading.comic, episode: next }) } : null;
          })()}
        />
      )}
    </div>
  );
}
