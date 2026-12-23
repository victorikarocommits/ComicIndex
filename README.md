# ComicIndex

Site em **React**, com visual inspirado no Disney+ (hero em destaque,
fileiras horizontais, página de detalhe), que lista os quadrinhos da
**Marvel** separados por **sagas**, eras editoriais e **ordem de
lançamento**, com busca, filtros (década, franquia, andamento) e o link de
cada série/saga no
[Timeline Comics](https://timelinecomics.blogspot.com/p/marvel.html).

## Leitor embutido

Clicar num quadrinho abre a página dele dentro do próprio site. Em
**"Ler aqui"**, o visualizador abre direto: na primeira vez você solta o
arquivo do quadrinho (**`.cbz`**, **`.zip`**, **`.pdf`** ou imagens das
páginas) e ele fica guardado no teu navegador (IndexedDB), ligado àquele
título — nas próximas, abre direto no leitor, com **zoom** (botões,
Ctrl+scroll, clique duplo, arrastar pra mover), **animação de virada de
página**, modo 1 ou 2 páginas, miniaturas, tela cheia, atalhos de teclado
e progresso salvo. Nenhum arquivo é enviado para servidor nenhum.

## Como os dados chegam (automático, sem cadastro manual)

Não existe API pública gratuita da Marvel sem chave (a oficial exige
`public key` + `private key` de desenvolvedor), então o ComicIndex usa a
fonte que já organiza esse material em português:

1. **`GET /api/comics`** (função serverless da Vercel, em `api/comics.js`) lê
   no servidor o índice Marvel do Timeline Comics
   (`timelinecomics.blogspot.com/p/marvel.html`) — que traz capa, título
   original, ano de lançamento, título no Brasil, andamento
   (Completo ou `x/y`) e o link do post de cada série/saga.
2. Em seguida junta os posts `(Marvel)` da **API de feeds do Blogger**
   (`/feeds/posts/summary`), que traz o que foi publicado depois e ainda não
   entrou no índice.
3. O resultado é deduplicado, ordenado por ano e fica em cache na CDN por
   1 dia (`s-maxage=86400`). Quando o Timeline atualizar, o site acompanha
   sozinho.
4. No front, `src/lib/catalog.js` classifica cada entrada automaticamente:
   **era editorial** (pelo ano), **franquia** (Homem-Aranha, X-Men,
   Vingadores…) e **saga/evento** (Guerras Secretas, Dinastia M, Guerra
   Civil…), casando título original e brasileiro com uma lista curada das
   grandes sagas em ordem de lançamento.

Se a API não estiver disponível (por exemplo, rodando só o Vite local), o
front cai para a leitura direta do feed do Blogger via JSONP.

## Rodando local

```bash
npm install
npm run dev
```

Para testar a função `/api/comics` junto, use `vercel dev` ou faça o deploy.

## Deploy na Vercel

O repositório já vem com `vercel.json` (framework Vite, build `npm run build`,
saída `dist`, rewrite de SPA preservando `/api`). É só importar o repo na
Vercel — nenhuma variável de ambiente é necessária.

## Estrutura

```
api/comics.js        # API automática (índice Timeline + feed Blogger)
src/App.jsx          # interface: abas, busca, filtros, cards, detalhe
src/lib/catalog.js   # eras, franquias, sagas e classificação automática
src/styles.css       # visual
```

## Aviso

Projeto de fã, sem afiliação com a Marvel. Capas, títulos e links pertencem
aos seus respectivos donos e são apenas referenciados a partir do
Timeline Comics.
