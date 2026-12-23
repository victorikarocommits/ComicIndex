// Classificação automática do catálogo: eras editoriais, franquias e as
// grandes sagas/eventos da Marvel. Tudo é derivado do título, do título no
// Brasil e do ano que vêm da API — nenhum quadrinho é cadastrado na mão.

export function normalize(text = '') {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export const ERAS = [
  { id: 'ouro', name: 'Era de Ouro', range: '1939–1960', from: 1939, to: 1960, blurb: 'Timely/Atlas: Capitão América, Namor, Tocha Humana original e os primeiros heróis.' },
  { id: 'prata', name: 'Era de Prata — nasce o Universo Marvel', range: '1961–1969', from: 1961, to: 1969, blurb: 'Quarteto Fantástico, Homem-Aranha, X-Men, Vingadores: Stan Lee, Jack Kirby e Steve Ditko criam tudo.' },
  { id: 'bronze', name: 'Era de Bronze', range: '1970–1979', from: 1970, to: 1979, blurb: 'Guerra Kree-Skrull, a nova fase dos X-Men, Luke Cage, Motoqueiro Fantasma e heróis mais sombrios.' },
  { id: 'anos80', name: 'Anos 80 — Guerras Secretas e mutantes', range: '1980–1989', from: 1980, to: 1989, blurb: 'Saga da Fênix Negra, Dias de um Futuro Esquecido, Guerras Secretas e a era de ouro dos X-Men.' },
  { id: 'anos90', name: 'Anos 90 — crossovers e excessos', range: '1990–1999', from: 1990, to: 1999, blurb: 'Desafio Infinito, Era do Apocalipse, Saga do Clone, Carnificina Total e capas cromadas.' },
  { id: 'knights', name: 'Marvel Knights & Ultimate', range: '2000–2004', from: 2000, to: 2004, blurb: 'Demolidor de Bendis, Ultimate Homem-Aranha, X-Men de Morrison e a Marvel se reinventando.' },
  { id: 'eventos', name: 'Era dos grandes eventos', range: '2005–2011', from: 2005, to: 2011, blurb: 'Dinastia M, Guerra Civil, Invasão Secreta, Reinado Sombrio, Cerco e Essência do Medo.' },
  { id: 'now', name: 'Marvel NOW!', range: '2012–2014', from: 2012, to: 2014, blurb: 'Vingadores vs. X-Men, Infinito, Pecado Original e o relançamento de quase tudo.' },
  { id: 'and', name: 'All-New, All-Different & Legacy', range: '2015–2018', from: 2015, to: 2018, blurb: 'Guerras Secretas (2015), Guerra Civil II, Império Secreto e a nova geração de heróis.' },
  { id: 'krakoa', name: 'Fresh Start & Era Krakoa', range: '2019–2022', from: 2019, to: 2022, blurb: 'Guerra dos Reinos, Dinastia X/Potências de X e os mutantes fundando uma nação.' },
  { id: 'atual', name: 'Marvel atual', range: '2023–hoje', from: 2023, to: 9999, blurb: 'Queda de X, Caçada Sangrenta, Um Mundo sob Destino e o que está saindo agora.' },
  { id: 'sem-ano', name: 'Sem ano no índice', range: '—', from: null, to: null, blurb: 'Entradas do Timeline Comics sem ano informado (muitas são sagas e especiais).' },
];

export function eraForYear(year) {
  if (!year) return ERAS[ERAS.length - 1];
  return ERAS.find((era) => era.from !== null && year >= era.from && year <= era.to) || ERAS[ERAS.length - 1];
}

const FRANCHISES = [
  ['Homem-Aranha', ['spider', 'aranha', 'venom', 'carnage', 'carnificina', 'silk', 'gwen', 'miles morales', 'kraven', 'octopus', 'duende', 'goblin']],
  ['X-Men & Mutantes', ['x men', 'x force', 'x factor', 'mutant', 'mutante', 'wolverine', 'deadpool', 'cable', 'gambit', 'rogue', 'vampira', 'phoenix', 'fenix', 'apocalypse', 'apocalipse', 'magneto', 'new mutants', 'novos mutantes', 'excalibur', 'weapon x', 'arma x', 'daken', 'x 23', 'laura', 'cyclops', 'ciclope', 'storm', 'tempestade', 'jean grey', 'emma frost', 'psylocke', 'colossus', 'nightcrawler', 'noturno', 'angel', 'anjo', 'iceman', 'homem de gelo', 'beast', 'fera', 'kitty', 'shadowcat', 'domino', 'bishop', 'legion', 'legiao', 'hellfire', 'krakoa', 'mister sinister', 'senhor sinistro']],
  ['Vingadores', ['avengers', 'vingadores', 'ultimates', 'supremos', 'young avengers', 'jovens vingadores', 'west coast', 'costa oeste', 'a force', 'v force', 'champions', 'campeoes']],
  ['Quarteto Fantástico', ['fantastic four', 'quarteto fantastico', 'fantastic', 'quarteto', 'future foundation', 'fundacao futuro', 'thing', 'coisa', 'human torch', 'tocha humana', 'invisible woman', 'mulher invisivel', 'mister fantastic', 'senhor fantastico', 'doctor doom', 'doutor destino', 'galactus', 'silver surfer', 'surfista prateado', 'namor', 'sub mariner', 'inumanos', 'inhumans']],
  ['Capitão América', ['captain america', 'capitao america', 'winter soldier', 'soldado invernal', 'falcon', 'falcao', 'bucky', 'red skull', 'caveira vermelha']],
  ['Homem de Ferro', ['iron man', 'homem de ferro', 'ironheart', 'coracao de ferro', 'war machine', 'maquina de combate', 'mandarin', 'mandarim']],
  ['Thor & Asgard', ['thor', 'asgard', 'loki', 'odin', 'valkyrie', 'valquiria', 'angela', 'hercules', 'hercules', 'beta ray', 'sif', 'hela', 'ragnarok']],
  ['Hulk', ['hulk', 'she hulk', 'mulher hulk', 'red hulk', 'hulk vermelho', 'abomination', 'abominavel', 'leader', 'lider']],
  ['Demolidor & heróis urbanos', ['daredevil', 'demolidor', 'punisher', 'justiceiro', 'luke cage', 'jessica jones', 'iron fist', 'punho de ferro', 'defenders', 'defensores', 'moon knight', 'cavaleiro da lua', 'elektra', 'kingpin', 'rei do crime', 'alias', 'heroes for hire', 'herois de aluguel']],
  ['Doutor Estranho & místico', ['doctor strange', 'doutor estranho', 'strange', 'estranho', 'scarlet witch', 'feiticeira escarlate', 'ghost rider', 'motoqueiro fantasma', 'blade', 'morbius', 'werewolf', 'lobisomem', 'man thing', 'homem coisa', 'dormammu', 'clea', 'wong', 'damnation', 'midnight sons', 'filhos da meia noite']],
  ['Pantera Negra & Wakanda', ['black panther', 'pantera negra', 'wakanda', 'shuri', 'okoye']],
  ['Guardiões & cósmico', ['guardians', 'guardioes', 'nova', 'thanos', 'adam warlock', 'quasar', 'eternals', 'eternos', 'celestials', 'celestiais', 'star lord', 'senhor das estrelas', 'gamora', 'drax', 'rocket', 'groot', 'mantis', 'captain marvel', 'capita marvel', 'ms marvel', 'mar vell', 'photon', 'spectrum', 'infinity', 'infinito', 'annihilation', 'aniquilacao', 'kree', 'skrull', 'shi ar', 'phoenix force']],
  ['S.H.I.E.L.D. & espionagem', ['shield', 's h i e l d', 'nick fury', 'black widow', 'viuva negra', 'hawkeye', 'gaviao arqueiro', 'mockingbird', 'harpia', 'agent', 'agente', 'secret warriors', 'guerreiros secretos', 'hydra']],
  ['Star Wars', ['star wars', 'jedi', 'sith', 'darth', 'luke skywalker', 'han solo', 'leia', 'chewbacca', 'mandalorian', 'aphra', 'lando', 'thrawn', 'vader']],
  ['Ultimate', ['ultimate', 'ultimates', 'supremos']],
  ['Ant-Man & cia.', ['ant man', 'homem formiga', 'wasp', 'vespa', 'giant man', 'homem gigante', 'yellowjacket', 'jaqueta amarela']],
];

export function franchiseFor(comic) {
  const haystack = ` ${normalize(`${comic.title} ${comic.brTitle || ''}`)} `;
  for (const [name, keywords] of FRANCHISES) {
    if (keywords.some((k) => haystack.includes(` ${k} `) || haystack.includes(` ${k}:`) || haystack.includes(k))) return name;
  }
  return 'Universo Marvel';
}

// As grandes sagas/eventos, em ordem de lançamento. `aliases` são procurados
// no título original e no título brasileiro; `exclude` evita confusão entre
// sagas com nome parecido (Guerras Secretas x Guerras Secretas II, etc.).
export const SAGAS = [
  { name: 'Guerra Kree-Skrull', original: 'Kree-Skrull War', year: 1971, aliases: ['kree skrull'], blurb: 'Vingadores no meio da guerra entre dois impérios alienígenas.' },
  { name: 'Saga de Korvac', original: 'The Korvac Saga', year: 1978, aliases: ['korvac'], blurb: 'Um homem vira deus e os Vingadores nem percebem.' },
  { name: 'Saga da Fênix Negra', original: 'The Dark Phoenix Saga', year: 1980, aliases: ['dark phoenix', 'fenix negra'], blurb: 'Jean Grey, a Força Fênix e o sacrifício mais famoso dos X-Men.' },
  { name: 'Dias de um Futuro Esquecido', original: 'Days of Future Past', year: 1981, aliases: ['days of future past', 'dias de um futuro esquecido', 'futuro esquecido'], blurb: 'Kitty Pryde volta no tempo para impedir o extermínio mutante.' },
  { name: 'Guerras Secretas', original: 'Marvel Super Heroes: Secret Wars', year: 1984, aliases: ['secret wars', 'guerras secretas'], exclude: ['secret wars ii', 'guerras secretas ii', 'secret secret', 'secretas guerras', '2099', 'battleworld', 'batteworld', 'mundo de batalha', 'journal', 'diario', 'deadpool'], yearTo: 1984, blurb: 'O Beyonder joga heróis e vilões num planeta para lutar. O primeiro grande evento da Marvel.' },
  { name: 'Guerras Secretas II', original: 'Secret Wars II', year: 1985, aliases: ['secret wars ii', 'guerras secretas ii'], blurb: 'O Beyonder vem para a Terra entender a humanidade. Dá ruim.' },
  { name: 'Massacre de Mutantes', original: 'Mutant Massacre', year: 1986, aliases: ['mutant massacre', 'massacre de mutantes', 'massacre mutante'], blurb: 'Os Carrascos chacinam os Morlocks e os X-Men chegam tarde.' },
  { name: 'Queda dos Mutantes', original: 'Fall of the Mutants', year: 1988, aliases: ['fall of the mutants', 'queda dos mutantes'], blurb: 'X-Men, X-Factor e Novos Mutantes encaram o fim do mundo, cada um do seu jeito.' },
  { name: 'Inferno', original: 'Inferno', year: 1988, aliases: ['inferno'], yearTo: 1989, blurb: 'Demônios invadem Nova York e Madelyne Pryor cobra a conta.' },
  { name: 'Atos de Vingança', original: 'Acts of Vengeance', year: 1989, aliases: ['acts of vengeance', 'atos de vinganca'], blurb: 'Os vilões trocam de inimigos para pegar os heróis de surpresa.' },
  { name: 'Desafio Infinito', original: 'The Infinity Gauntlet', year: 1991, aliases: ['infinity gauntlet', 'desafio infinito', 'manopla do infinito'], blurb: 'Thanos com as Joias do Infinito apaga metade do universo. Sim, daqui saiu o filme.' },
  { name: 'Guerra Infinita', original: 'The Infinity War', year: 1992, aliases: ['infinity war', 'guerra infinita'], exclude: ['infinity wars', 'guerras infinitas'], blurb: 'Magus, a metade má de Adam Warlock, quer o universo.' },
  { name: 'Carnificina Total', original: 'Maximum Carnage', year: 1993, aliases: ['maximum carnage', 'carnificina total'], blurb: 'Carnificina solto em Nova York e o Aranha precisando de todo mundo.' },
  { name: 'Era do Apocalipse', original: 'Age of Apocalypse', year: 1995, aliases: ['age of apocalypse', 'era do apocalipse'], blurb: 'Legião mata Xavier no passado e Apocalipse domina o mundo.' },
  { name: 'Saga do Clone', original: 'Clone Saga', year: 1994, aliases: ['clone saga', 'saga do clone'], blurb: 'Ben Reilly, clones e a pergunta: quem é o verdadeiro Peter Parker?' },
  { name: 'Massacre (Onslaught)', original: 'Onslaught', year: 1996, aliases: ['onslaught'], blurb: 'A fusão de Xavier e Magneto quase acaba com os heróis.' },
  { name: 'Heróis Renascem', original: 'Heroes Reborn', year: 1996, aliases: ['heroes reborn', 'herois renascem', 'herois renascidos'], blurb: 'Vingadores e Quarteto recomeçam num universo de bolso.' },
  { name: 'Vingadores: A Queda', original: 'Avengers Disassembled', year: 2004, aliases: ['disassembled', 'vingadores a queda', 'a queda'], blurb: 'Feiticeira Escarlate surta e os Vingadores acabam.' },
  { name: 'Dinastia M', original: 'House of M', year: 2005, aliases: ['house of m', 'dinastia m'], exclude: ['what if', 'e se'], yearTo: 2006, blurb: '"Chega de mutantes." Wanda reescreve a realidade e depois apaga quase todos.' },
  { name: 'Guerra Civil', original: 'Civil War', year: 2006, aliases: ['civil war', 'guerra civil'], exclude: ['civil war ii', 'guerra civil ii'], yearTo: 2007, blurb: 'Registro de super-heróis: Capitão América contra Homem de Ferro.' },
  { name: 'Planeta Hulk', original: 'Planet Hulk', year: 2006, aliases: ['planet hulk', 'planeta hulk'], blurb: 'Exilado no espaço, Hulk vira gladiador e depois rei.' },
  { name: 'Hulk Contra o Mundo', original: 'World War Hulk', year: 2007, aliases: ['world war hulk', 'hulk contra o mundo'], blurb: 'Hulk volta para a Terra querendo vingança dos Illuminati.' },
  { name: 'Invasão Secreta', original: 'Secret Invasion', year: 2008, aliases: ['secret invasion', 'invasao secreta'], blurb: 'Skrulls infiltrados em todo lugar. Quem você ama pode ser um deles.' },
  { name: 'Reinado Sombrio', original: 'Dark Reign', year: 2009, aliases: ['dark reign', 'reinado sombrio'], blurb: 'Norman Osborn no comando da segurança do país. O que pode dar errado?' },
  { name: 'Cerco', original: 'Siege', year: 2010, aliases: ['siege', 'cerco'], yearFrom: 2009, yearTo: 2011, blurb: 'Osborn ataca Asgard e a era dos heróis volta na marra.' },
  { name: 'Essência do Medo', original: 'Fear Itself', year: 2011, aliases: ['fear itself', 'essencia do medo'], blurb: 'O Deus do Medo desperta e martelos caem do céu.' },
  { name: 'Vingadores vs. X-Men', original: 'Avengers vs. X-Men', year: 2012, aliases: ['avengers vs x men', 'vingadores vs x men', 'avengers versus x men', 'avx'], blurb: 'A Força Fênix voltando e os dois maiores times se matando por ela.' },
  { name: 'Era de Ultron', original: 'Age of Ultron', year: 2013, aliases: ['age of ultron', 'era de ultron'], blurb: 'Ultron venceu. Wolverine tenta consertar no passado e piora tudo.' },
  { name: 'Infinito', original: 'Infinity', year: 2013, aliases: ['infinity'], exclude: ['gauntlet', 'desafio', 'war', 'guerra', 'countdown', 'contagem', 'watch', 'vigia', 'crusade', 'cruzada', 'abyss', 'abismo', 'entity', 'entidade'], yearFrom: 2013, yearTo: 2014, blurb: 'Thanos invade a Terra enquanto os Vingadores estão no espaço. Hickman no auge.' },
  { name: 'Pecado Original', original: 'Original Sin', year: 2014, aliases: ['original sin', 'pecado original'], blurb: 'Quem matou o Vigia? E o que ele viu de todo mundo?' },
  { name: 'Guerras Secretas (2015)', original: 'Secret Wars', year: 2015, aliases: ['secret wars', 'guerras secretas', 'battleworld', 'batteworld', 'mundo de batalha'], exclude: ['deadpool', 'secret secret', 'secretas guerras'], yearFrom: 2015, yearTo: 2016, blurb: 'O multiverso acaba, sobra o Mundo de Batalha do Doutor Destino.' },
  { name: 'Guerra Civil II', original: 'Civil War II', year: 2016, aliases: ['civil war ii', 'guerra civil ii'], blurb: 'Prever o futuro ou não? Capitã Marvel contra Homem de Ferro.' },
  { name: 'Império Secreto', original: 'Secret Empire', year: 2017, aliases: ['secret empire', 'imperio secreto'], blurb: 'Capitão América da Hydra toma os Estados Unidos.' },
  { name: 'Guerras Infinitas', original: 'Infinity Wars', year: 2018, aliases: ['infinity wars', 'guerras infinitas', 'infinity countdown', 'contagem regressiva infinita'], blurb: 'Gamora com as Joias e heróis fundidos uns com os outros.' },
  { name: 'Guerra dos Reinos', original: 'War of the Realms', year: 2019, aliases: ['war of the realms', 'guerra dos reinos', 'war of realms'], blurb: 'Malekith invade a Terra com exércitos dos Dez Reinos.' },
  { name: 'Dinastia X / Potências de X', original: 'House of X / Powers of X', year: 2019, aliases: ['house of x', 'powers of x', 'dinastia x', 'potencias de x'], blurb: 'Hickman reinventa os mutantes: Krakoa, ressurreição e Moira MacTaggert.' },
  { name: 'Impéryo', original: 'Empyre', year: 2020, aliases: ['empyre', 'impyero', 'imperyo'], blurb: 'Kree e Skrulls juntos contra os Cotati. E os Vingadores no meio.' },
  { name: 'Rei das Trevas', original: 'King in Black', year: 2020, aliases: ['king in black', 'rei das trevas', 'rei de preto'], blurb: 'Knull, o deus dos simbiontes, chega para apagar a luz.' },
  { name: 'Dia do Julgamento', original: 'A.X.E.: Judgment Day', year: 2022, aliases: ['judgment day', 'dia do julgamento', 'a x e'], blurb: 'Eternos, X-Men e Vingadores julgados por um Celestial.' },
  { name: 'Queda de X', original: 'Fall of X', year: 2023, aliases: ['fall of x', 'queda de x'], blurb: 'O fim da Era Krakoa, com a Orchis caçando mutantes.' },
  { name: 'Caçada Sangrenta', original: 'Blood Hunt', year: 2024, aliases: ['blood hunt', 'cacada sangrenta'], blurb: 'Vampiros apagam o sol e tomam o planeta.' },
  { name: 'Um Mundo sob Destino', original: 'One World Under Doom', year: 2025, aliases: ['one world under doom', 'um mundo sob destino'], blurb: 'Doutor Destino vira o governante do mundo. E, pior: funciona.' },
];

export function sagasFor(comic) {
  const haystack = normalize(`${comic.title} ${comic.brTitle || ''}`);
  return SAGAS.filter((saga) => {
    if (!saga.aliases.some((alias) => haystack.includes(normalize(alias)))) return false;
    if (saga.exclude?.some((bad) => haystack.includes(normalize(bad)))) return false;
    if (comic.year) {
      const from = saga.yearFrom ?? saga.year - 1;
      const to = saga.yearTo ?? saga.year + 2;
      if (comic.year < from || comic.year > to) return false;
    }
    return true;
  });
}

// Enriquece cada quadrinho com era, franquia e sagas. Quando o índice não
// traz o ano mas o título é de uma saga conhecida, usa o ano da saga para
// ordenar (marcado como aproximado).
export function slugify(text = '') {
  return normalize(text).replace(/\s+/g, '-') || 'quadrinho';
}

// URL própria de cada quadrinho: /comic/<titulo>-<ano> (ex.: /comic/sentry-2018).
// Se duas entradas gerarem o mesmo slug, as seguintes ganham -2, -3… numa
// ordem estável (pelo id), pra link compartilhado não trocar de dono.
function assignSlugs(comics) {
  const groups = new Map();
  for (const comic of comics) {
    const base = slugify(comic.title) + (comic.year ? `-${comic.year}` : '');
    if (!groups.has(base)) groups.set(base, []);
    groups.get(base).push(comic);
  }
  const slugs = new Map();
  for (const [base, group] of groups) {
    [...group].sort((a, b) => String(a.id).localeCompare(String(b.id)))
      .forEach((comic, i) => slugs.set(comic.id, i === 0 ? base : `${base}-${i + 1}`));
  }
  return slugs;
}

export function enrich(comics) {
  const slugs = assignSlugs(comics);
  return comics.map((comic) => {
    const sagas = sagasFor(comic);
    const year = comic.year || sagas[0]?.year || null;
    return {
      ...comic,
      slug: slugs.get(comic.id),
      year,
      yearApprox: !comic.year && Boolean(year),
      era: eraForYear(year),
      franchise: franchiseFor(comic),
      sagas: sagas.map((s) => s.name),
    };
  });
}

// Fallback sem servidor (ex.: `npm run dev` sem a função da Vercel):
// lê a API de feeds do Blogger direto do navegador via JSONP e filtra os
// posts "(Marvel)".
export function loadFromBloggerFeed() {
  const starts = [1, 501, 1001, 1501, 2001];
  const loadPage = (start) => new Promise((resolve) => {
    const callback = `__comicindex_${start}_${Date.now()}`;
    const script = document.createElement('script');
    const done = (entries) => { delete window[callback]; script.remove(); resolve(entries); };
    window[callback] = (data) => done(data.feed?.entry || []);
    script.onerror = () => done([]);
    script.src = `https://timelinecomics.blogspot.com/feeds/posts/summary?alt=json-in-script&max-results=500&start-index=${start}&callback=${callback}`;
    document.head.appendChild(script);
    setTimeout(() => { if (window[callback]) done([]); }, 20000);
  });

  return Promise.all(starts.map(loadPage)).then((pages) => {
    const comics = [];
    for (const entry of pages.flat()) {
      const rawTitle = entry.title?.$t || '';
      if (!/\(marvel\)\s*$/i.test(rawTitle)) continue;
      const url = (entry.link || []).find((l) => l.rel === 'alternate')?.href || '';
      const summary = entry.summary?.$t || '';
      const yearMatch = rawTitle.match(/\b(19[3-9]\d|20[0-4]\d)\b/) || summary.match(/Titulo Original\s*Ano\s*\n?[^\n]*\n?\s*(19[3-9]\d|20[0-4]\d)/i);
      const brMatch = summary.match(/Titulo no Brasil\s*Andamento\s*\n?([^\n]+)/i);
      const title = rawTitle.replace(/\s*-\s*(19|20)\d{2}\s*\(marvel\)\s*$/i, '').replace(/\s*\(marvel\)\s*$/i, '').trim();
      comics.push({
        id: `${url}|${title.toLowerCase()}`,
        title,
        brTitle: brMatch ? brMatch[1].replace(/\bcompletos?\b\.?$/i, '').replace(/\d+\s*\/\s*\d+\s*$/, '').trim() : '',
        year: yearMatch ? Number(yearMatch[1]) : null,
        cover: (entry['media$thumbnail']?.url || '').replace(/\/(s\d+(-c)?|w\d+)\//, '/s400/'),
        url,
        status: /complet/i.test(summary.slice(0, 400)) ? 'complete' : 'unknown',
        progress: /complet/i.test(summary.slice(0, 400)) ? 'Completo' : '',
      });
    }
    return comics;
  });
}

export async function loadCatalog() {
  try {
    const res = await fetch('/api/comics');
    if (!res.ok) throw new Error(`API ${res.status}`);
    const data = await res.json();
    if (!data.comics?.length) throw new Error('API vazia');
    return { comics: enrich(data.comics), source: data.source, updatedAt: data.updatedAt };
  } catch {
    const comics = await loadFromBloggerFeed();
    return { comics: enrich(comics), source: 'blogger-feed (direto do navegador)', updatedAt: new Date().toISOString() };
  }
}
