// Leitor de .cbr (RAR) no navegador, via unrar compilado pra WebAssembly.
// Extrai o arquivo inteiro numa passada só, em segundo plano: RAR sólido
// precisa descomprimir em sequência, então extrair página por página
// recomeçava do zero toda vez e demorava horrores. A primeira página
// aparece assim que sai da passada; o resto continua atrás.
import unrarWasmUrl from 'node-unrar-js/esm/js/unrar.wasm?url';

const IMAGE_RE = /\.(jpe?g|png|webp|gif|avif|bmp)$/i;
let wasmBinaryPromise = null;

function loadWasm() {
  if (!wasmBinaryPromise) {
    wasmBinaryPromise = fetch(unrarWasmUrl).then((res) => {
      if (!res.ok) throw new Error('Não consegui carregar o motor de leitura de .cbr.');
      return res.arrayBuffer();
    });
  }
  return wasmBinaryPromise;
}

export async function openCbrPages(file, sortPages) {
  const [{ createExtractorFromData }, wasmBinary, data] = await Promise.all([
    import('node-unrar-js'),
    loadWasm(),
    file.arrayBuffer(),
  ]);
  const listExtractor = await createExtractorFromData({ wasmBinary, data });
  const names = [...listExtractor.getFileList().fileHeaders]
    .filter((header) => !header.flags.directory && IMAGE_RE.test(header.name))
    .map((header) => header.name);
  const sorted = sortPages(names.map((name) => ({ name }))).map((entry) => entry.name);
  if (!sorted.length) throw new Error('Não achei páginas (imagens) dentro desse .cbr.');

  const cache = new Map(); // nome normalizado -> object URL
  const waiters = new Map(); // nome normalizado -> [{resolve, reject}]
  let jobError = null;
  let jobDone = false;
  const keyOf = (name) => name.replace(/\\/g, '/').toLowerCase();

  const settle = (name, url, error) => {
    const pending = waiters.get(keyOf(name)) || [];
    waiters.delete(keyOf(name));
    for (const waiter of pending) {
      if (error) waiter.reject(error);
      else waiter.resolve(url);
    }
  };

  // Passada única de extração, cedendo a vez pra interface entre páginas.
  (async () => {
    try {
      const extractor = await createExtractorFromData({ wasmBinary, data });
      const extracted = extractor.extract();
      for (const arcFile of extracted.files) {
        const { name } = arcFile.fileHeader;
        if (arcFile.extraction && IMAGE_RE.test(name)) {
          const url = URL.createObjectURL(new Blob([arcFile.extraction]));
          cache.set(keyOf(name), url);
          settle(name, url, null);
        }
        // eslint-disable-next-line no-await-in-loop
        await new Promise((resolve) => { setTimeout(resolve, 0); });
      }
      jobDone = true;
      // Página que não saiu da extração não pode ficar girando pra sempre.
      for (const name of [...waiters.keys()]) {
        settle(name, null, new Error('Essa página não saiu do arquivo .cbr. Tenta a próxima.'));
      }
    } catch (err) {
      jobError = err;
      jobDone = true;
      for (const name of [...waiters.keys()]) settle(name, null, err);
    }
  })();

  return sorted.map((name) => ({
    name,
    url: null,
    load: () => {
      if (cache.has(keyOf(name))) return Promise.resolve(cache.get(keyOf(name)));
      if (jobError) return Promise.reject(jobError);
      if (jobDone) return Promise.reject(new Error('Essa página não saiu do arquivo .cbr. Tenta a próxima.'));
      return new Promise((resolve, reject) => {
        const pending = waiters.get(keyOf(name)) || [];
        pending.push({ resolve, reject });
        waiters.set(keyOf(name), pending);
      });
    },
  }));
}
