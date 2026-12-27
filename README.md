# Geo Explorer — Firefox × Opencode Go

Fork de [Free-AI-Things/Geo-Explorer](https://github.com/Free-AI-Things/Geo-Explorer) convertido em **extensão Firefox (Manifest V3)** e ligado a **qualquer modelo de conversa do Opencode Go**.

O projeto original é um app React (export do AI Studio) preso ao `gemini-2.5-flash` e ao SDK `@google/genai`, com Google Search/Maps como ferramentas. Este fork preserva a interface, os prompts forenses de geolocalização e as diretivas de mapa (`MAP_QUERY`, `SUGGESTIONS`, `DIRECTIONS_QUERY`), mas troca o motor de IA por um cliente multi-protocolo do Opencode Go e empacota tudo como extensão de barra lateral do Firefox.

## O que mudou

| Original | Fork Firefox |
| --- | --- |
| App web com Tailwind via CDN e importmap remoto | Extensão MV3 com CSS/JS locais (CSP `script-src 'self'`), barra lateral (`sidebar_action`) e página de opções |
| `@google/genai` + `gemini-2.5-flash` fixo | Catálogo ao vivo de `https://opencode.ai/inference/go/v1/models`, qualquer modelo de conversa selecionável |
| Tools `googleSearch` / `googleMaps` do Gemini | Raciocínio forense do próprio modelo + mapa Google embutido dirigido pelas diretivas do prompt |
| Chave `GEMINI_API_KEY` via `process.env` | Chave `oc_sk_...` guardada no `browser.storage.local`, configurável na página de opções |
| Sessão gerenciada pelo SDK | `x-opencode-session` estável gerado no background, renovado em "Nova conversa" |
| Streaming de um único formato | Streaming unificado para 4 protocolos do catálogo Go |
| Upload de arquivo local | Botão **Enviar imagem** captura a vista atual da aba do Google Maps em tempo real, com coordenadas/zoom/URL e recorte do painel do mapa |
| Chat sem anotações | Diretiva `ANNOTATIONS:` com círculos, retângulos, linhas e texto (cores nomeadas ou hex, coordenadas normalizadas 0..1), renderizada em SVG sobre a imagem analisada, com legenda e botão para mostrar/ocultar |
| Respostas sem verificação externa | Pesquisa web acionada pelo próprio modelo (`WEB_SEARCH:`) em Wikipedia (PT/EN), OpenStreetMap Nominatim e DuckDuckGo Lite, com citações `[1]`, `[2]`, lista de fontes clicáveis e regra de contradizer/corrigir hipóteses; toggle 🔍 na barra lateral e opção nas configurações |

### Protocolos suportados automaticamente

O catálogo `/v1/models` declara o protocolo de cada modelo; o background escolhe e monta a requisição correspondente:

- `chat-completions` → `POST {api}/chat/completions` (SSE `choices[].delta.content`)
- `responses` → `POST {api}/responses` (SSE `response.output_text.delta`)
- `messages` → `POST {api}/messages` (Anthropic Messages, `anthropic-version: 2023-06-01`, `content_block_delta`)
- `generate-content` → `POST {api}/models/{id}:generateContent` (Google, `inlineData` + `systemInstruction`)

Modelos de embedding e `systemone`/decisão são filtrados automaticamente. Modelos sem suporte a imagem continuam funcionando por texto (anexo ignorado com aviso); modelos com visão recebem a imagem convertida para um MIME aceito e limitada a 2048 px.

### Anotações desenhadas pelo modelo

Com a `RULE G` do prompt, o modelo emite `ANNOTATIONS:` com um array JSON de formas sobre a imagem (foto enviada ou captura ao vivo do mapa): `circle`, `rect`, `line` e `text`, com `color` (nomeado ou `#rrggbb`) e `label`. Coordenadas são normalizadas `0..1`, permitindo que o SVG mantenha círculos com proporção correta em qualquer dimensão de imagem. As formas são desenhadas sobre o anexo analisado, com legenda colorida na resposta e botão **Ocultar/Mostrar anotações**.

### Pesquisa web para acurácia

Com a `RULE H`, quando o modelo precisa confirmar um local ou fato, ele emite `WEB_SEARCH:` com 1 a 3 consultas específicas. O background executa as pesquisas em paralelo (Wikipedia PT/EN, Nominatim, DuckDuckGo Lite), deduplica os resultados e devolve as fontes ao modelo em uma segunda rodada, antes da resposta final. O modelo deve citar `[1]`, `[2]`, confrontar as fontes com as pistas visuais e declarar incerteza ou usar `SUGGESTIONS` se a confirmação falhar. Máximo de 2 rodadas de pesquisa por mensagem; pode ser desligado pelo botão 🔍 ou nas configurações.

### Captura do Google Maps em tempo real

- `src/content/map-watcher.ts` é injetado apenas em `https://www.google.com/maps/*` e `https://maps.google.com/*`. Ele localiza o maior painel visível do mapa, extrai coordenadas/zoom/lugar da URL (`@lat,lon,zoom`, `/place/`, `!3d...!4d...`, `?q=`) e notifica o background a cada mudança de URL/título, mantendo o indicador **● Google Maps ao vivo** atualizado na barra lateral.
- O botão **Enviar imagem · Google Maps ao vivo** solicita a permissão de captura (`<all_urls>` / `activeTab`) no clique e chama `CAPTURE_MAP` no background. O background usa `browser.tabs.captureTab(tabId, { rect })` (Firefox) com fallback para `captureVisibleTab`, recorta para o painel do mapa, limita a 2048 px e devolve PNG + contexto. **Só captura abas cuja URL é do Google Maps** (`isGoogleMapsUrl`); nenhuma outra aba é capturada.
- A captura é anexada à mensagem como imagem e o contexto (`Vista`, `URL`, coordenadas) é incluído no texto do prompt; modelos sem visão recebem o contexto textual com aviso de que o anexo foi ignorado.

## Compatibilidade

Testado e validado no **Mozilla Firefox 162.0.2** (Linux). Manifesto declara `strict_min_version: 140.0` por causa do consentimento de coleta de dados do Firefox (`data_collection_permissions.required: ["none"]`).

## Build

```bash
npm install
npm run build      # gera dist/ (carregável unpacked)
npm run package    # gera geo-explorer-firefox.xpi
npm test           # 12 testes de catálogo, 4 protocolos e parser de diretivas
npm run lint       # web-ext lint (0 erros)
```

## Instalação no Firefox 162.0.2 (Release)

O Firefox Release **162.0.2** instalado em `/opt/firefox` exige assinatura Mozilla para qualquer instalação permanente: copiar o `.xpi` para `~/.config/mozilla/firefox/bfr2ekp3.default/extensions/` é descartado na inicialização (`ERROR_SIGNEDSTATE_REQUIRED`), e a política `SignatureEnforcement` não libera instalação não assinada nesse build. Por isso, use uma destas vias:

### Opção 1 — carregar no Firefox já aberto (temporária, sem reiniciar)

1. Abra `about:debugging#/runtime/this-firefox`.
2. Clique em **Carregar Add-on Temporário…** e selecione `/home/pedro/geo-explorer-firefox/dist/manifest.json`.
3. Clique no ícone de **Geo Explorer** na barra de ferramentas (ou na barra lateral do Firefox) para abrir a barra lateral; a engrenagem abre as configurações.
4. A extensão permanece ativa até fechar o Firefox (ou clicar em *Remover* em `about:debugging`).

### Opção 2 — rodar com `web-ext` (instalação temporária automática)

```bash
cd /home/pedro/geo-explorer-firefox
npm run dev
```
Abre `/opt/firefox/firefox` com `dist/` carregado como add-on temporário e recarrega a cada build.

### Opção 3 — instalação permanente (XPI assinado via AMO, inserção segura)

No **seu terminal**, sem colar chaves em nenhuma conversa:

```bash
cd /home/pedro/geo-explorer-firefox
./scripts/sign-and-install.sh
```

O script pede `AMO JWT issuer` e `AMO JWT secret` com eco desligado (`read -s`), mantém as chaves apenas na memória do processo, assina o pacote em canal `unlisted` (`web-ext sign`), copia o XPI assinado para `<perfil-padrão>/extensions/geo-explorer@ptfarina.local.xpi`, ajusta `extensions.autoDisableScopes=0` no `user.js` do perfil (necessário para um XPI assinado instalado por sideload não nascer desabilitado) e limpa as variáveis ao sair. As chaves não são gravadas em disco, não entram no histórico do shell nem no repositório.

Para atualizar uma versão assinada já instalada, rode o mesmo script novamente (o manifesto está em `1.1.0`) e reinicie o Firefox: o XPI assinado substitui o anterior em `<perfil>/extensions/`. Depois valide com:

```bash
./scripts/verify-installed.sh
```

Alternativa sem AMO: usar Firefox ESR / Developer Edition / Nightly com `xpinstall.signatures.required=false`, onde `geo-explorer-firefox.xpi` instala permanentemente via `about:addons → Instalar Add-on de Arquivo…`.

## Configuração

1. Abra **Configurações** (ícone de engrenagem na barra lateral ou `about:addons → Opções`).
2. Informe a **chave da API** criada em [opencode.ai/console](https://opencode.ai/console) para um workspace com assinatura **Go / Go Plus** (`oc_sk_...`).
3. Ajuste se quiser a Base URL (padrão `https://opencode.ai/inference/go`; aliases `https://opencode.ai/zen/go` também funcionam), o modelo e o máximo de tokens.
4. Clique em **Salvar e atualizar modelos** e depois em **Testar conexão** — o teste envia uma mensagem mínima ao modelo escolhido e mostra o protocolo usado.

Na barra lateral, o seletor no topo troca de modelo sem abrir as opções. `↻` atualiza o catálogo; a lixeira limpa a conversa e gera uma nova sessão; o ícone de mapa mostra/oculta o painel cartográfico.

## Privacidade e rede

A chave, o histórico de configurações e o cache do catálogo ficam em `browser.storage.local`. As mensagens, imagens e a chave são enviadas diretamente ao endpoint configurado (`opencode.ai` por padrão) a partir do background da extensão. O manifesto pede `activeTab`, `tabs` e `<all_urls>` porque o Firefox 162 exige `<all_urls>` ou grant de `activeTab` para a API de captura de aba; o código restringe a captura e o content script a URLs do Google Maps. Nenhum dado é enviado a servidores de terceiros além do endpoint escolhido pelo operador.

## Estrutura

```
public/manifest.json        manifesto MV3 (sidebar_action, background.scripts, content_scripts, Gecko ID)
src/background.ts           event page: storage, catálogo, sessão, captura do mapa, ponte de streaming
src/content/map-watcher.ts  content script do Google Maps: rect, coordenadas, zoom, atualizações ao vivo
src/shared/mapContext.ts    parsing de URLs do Google Maps e formatação do contexto
src/api/models.ts           /v1/models → modelos de conversa, protocolo e suporte a visão
src/api/opencode.ts         adaptadores dos 4 protocolos + leitura SSE
src/api/sse.ts              parser SSE
src/shared/directives.ts    parser de MAP_QUERY / SUGGESTIONS / DIRECTIONS_QUERY
src/ui/prompts.ts           prompts forenses adaptados do original
src/ui/App.tsx              barra lateral (chat + seletor de modelo + mapa)
src/ui/Options.tsx          página de configuração e teste de conexão
```

## Verificação realizada

- `npm test`: 21/21 testes (catálogo, adaptação dos 4 protocolos, SSE, erros HTTP, parser de diretivas, anotações, pesquisa web e URLs do Google Maps).
- `npm run lint`: 0 erros no `web-ext lint` (3 avisos de `innerHTML` interno do React e Android min-version).
- Firefox **162.0.2** headless via WebDriver BiDi: extensão carregada como add-on temporário, `options.html` e `sidebar.html` renderizados sem erros de console, `GET_MODELS` no background retornou **34 modelos de conversa** ao vivo de `opencode.ai/inference/go/v1/models` com protocolo e flag de visão corretos, sessão `ses_...` criada.
- Captura ao vivo verificada em aba real do Google Maps (`@-23.5505,-46.6333,15z`): content script extraiu `rect` 1366×682, coordenadas e zoom; `CAPTURE_MAP` devolveu PNG 1366×682 (~1,19 MB) e o clique em **Enviar imagem** renderizou a pré-visualização e o indicador **● Google Maps ao vivo**, sem erros de console.
- Fontes de pesquisa web testadas ao vivo dentro da extensão no Firefox 162: Wikipedia PT, Nominatim e DuckDuckGo Lite retornaram HTTP 200; toggle 🔍 e botão **Enviar imagem** presentes, 0 erros de console.
- Chamada autenticada a um modelo não foi executada nesta bancada (sem chave `oc_sk_...` disponível); use **Testar conexão** na página de opções com sua chave para validar o envio.

Licença: MIT (mantida do repositório original).
