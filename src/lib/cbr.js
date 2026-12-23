// Leitor de .cbr (RAR) no navegador, via unrar compilado pra WebAssembly.
// Carrega sob demanda: só baixa o motor quando um .cbr é aberto, e extrai
// só a página exibida (e vizinhas), igual ao CBZ.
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

  return sorted.map((name) => ({
    name,
    url: null,
    load: async () => {
      const extractor = await createExtractorFromData({ wasmBinary, data });
      const extracted = extractor.extract({ files: [name] });
      for (const arcFile of extracted.files) {
        if (arcFile.fileHeader.name === name && arcFile.extraction) {
          return URL.createObjectURL(new Blob([arcFile.extraction]));
        }
      }
      throw new Error(`Não consegui extrair a página ${name} do .cbr.`);
    },
  }));
}
