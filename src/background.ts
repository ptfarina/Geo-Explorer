import { DEFAULT_BASE_URL, fetchModelCatalog, normalizeBaseUrl, resolveProtocol, resolveProtocolBaseUrl, toChatModels, type CatalogModel } from './api/models';
import { sendChat } from './api/opencode';
import { ApiError, type ChatTurn, type GoModel, type Settings } from './api/types';
import { isGoogleMapsUrl, parseMapUrl, type MapContext } from './shared/mapContext';
import { extractWebSearches, stripWebSearches } from './shared/directives';
import { researchWeb, type WebSource } from './shared/webSearch';

declare const browser: any;

const STORAGE_KEY = 'geoExplorerSettings';
const CACHE_KEY = 'geoExplorerModelCache';
const CACHE_TTL_MS = 10 * 60 * 1000;

function makeSessionId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `ses_${hex}`;
}

async function getSettings(): Promise<Settings> {
  const stored = await browser.storage.local.get(STORAGE_KEY);
  const value = (stored?.[STORAGE_KEY] ?? {}) as Partial<Settings>;
  return {
    apiKey: value.apiKey ?? '',
    baseUrl: normalizeBaseUrl(value.baseUrl || DEFAULT_BASE_URL),
    model: value.model || 'hy4-flash',
    maxTokens: Number(value.maxTokens) || 8192,
    webSearch: value.webSearch !== false,
    sessionId: value.sessionId || makeSessionId(),
  };
}

async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const current = await getSettings();
  const next: Settings = {
    ...current,
    ...patch,
    baseUrl: normalizeBaseUrl(patch.baseUrl ?? current.baseUrl),
    maxTokens: Math.max(256, Number(patch.maxTokens ?? current.maxTokens) || 8192),
    webSearch: patch.webSearch ?? current.webSearch,
    sessionId: patch.sessionId || current.sessionId,
  };
  await browser.storage.local.set({ [STORAGE_KEY]: next });
  await updateBadge(next);
  return next;
}

async function updateBadge(settings: Settings): Promise<void> {
  try {
    if (!settings.apiKey) {
      await browser.action.setBadgeText({ text: 'KEY' });
      await browser.action.setBadgeBackgroundColor({ color: '#dc2626' });
    } else {
      await browser.action.setBadgeText({ text: '' });
    }
  } catch {
    // ação pode não existir em contextos de teste
  }
}

async function getCatalog(settings: Settings, force = false): Promise<CatalogModel[]> {
  const cached = await browser.storage.local.get(CACHE_KEY);
  const entry = cached?.[CACHE_KEY] as { baseUrl: string; at: number; raw: GoModel[] } | undefined;
  if (
    !force &&
    entry &&
    entry.baseUrl === settings.baseUrl &&
    Date.now() - entry.at < CACHE_TTL_MS
  ) {
    return toChatModels(entry.raw, settings.baseUrl);
  }

  const raw = await fetchModelCatalog(settings.baseUrl, settings.apiKey || undefined);
  await browser.storage.local.set({
    [CACHE_KEY]: { baseUrl: settings.baseUrl, at: Date.now(), raw: (raw as unknown as GoModel[]) },
  });
  return toChatModels(raw as unknown as GoModel[], settings.baseUrl);
}

function buildModelFallback(settings: Settings): CatalogModel {
  const id = settings.model;
  const protocol = 'chat-completions' as const;
  return {
    id,
    name: id,
    protocol,
    protocolBaseUrl: resolveProtocolBaseUrl({}, protocol, settings.baseUrl),
    vision: false,
    recommended_api: protocol,
    api: { [protocol]: { base_url: `${settings.baseUrl}/openai/v1` } },
    modalities: { input: ['text'], output: ['text'] },
  };
}

async function resolveModel(settings: Settings, modelId?: string): Promise<CatalogModel> {
  const id = modelId || settings.model;
  try {
    const models = await getCatalog(settings);
    const found = models.find((m) => m.id === id);
    if (found) return found;
  } catch {
    // catálogo offline: usa fallback determinístico pelo protocolo declarado
  }
  if (id && id !== settings.model) {
    return { ...buildModelFallback({ ...settings, model: id }), id, name: id };
  }
  return buildModelFallback(settings);
}

function serializeError(error: unknown): { status: number; message: string } {
  if (error instanceof ApiError) return { status: error.status, message: error.message };
  if (error instanceof Error) return { status: 500, message: error.message };
  return { status: 500, message: String(error) };
}

const MAX_CAPTURE_DIMENSION = 2048;

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não foi possível decodificar a captura da tela'));
    img.src = dataUrl;
  });
}

/** Recorta a captura da aba para o painel do mapa e limita a resolução enviada ao modelo. */
async function cropMapCapture(
  dataUrl: string,
  context: MapContext,
  alreadyCropped = false,
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadImage(dataUrl);
  const scale = !alreadyCropped && context.viewport?.width
    ? img.width / context.viewport.width
    : 1;
  const sx = alreadyCropped ? 0 : Math.max(0, Math.round((context.rect?.x ?? 0) * scale));
  const sy = alreadyCropped ? 0 : Math.max(0, Math.round((context.rect?.y ?? 0) * scale));
  const sw = alreadyCropped ? img.width : Math.min(
    Math.round((context.rect?.width ?? img.width / scale) * scale),
    img.width - sx,
  );
  const sh = alreadyCropped ? img.height : Math.min(
    Math.round((context.rect?.height ?? img.height / scale) * scale),
    img.height - sy,
  );
  const downscale = Math.min(1, MAX_CAPTURE_DIMENSION / Math.max(sw, sh));
  const width = Math.max(1, Math.round(sw * downscale));
  const height = Math.max(1, Math.round(sh * downscale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponível no background para recortar a captura');
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, width, height);
  return { dataUrl: canvas.toDataURL('image/png'), width, height };
}

async function activeMapContext(): Promise<{ tab: any; context: MapContext }> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab || !isGoogleMapsUrl(tab.url)) {
    throw new ApiError(
      400,
      'Nenhuma aba do Google Maps ativa. Abra o Google Maps e posicione a vista antes de enviar a imagem.',
    );
  }
  let context: MapContext = {
    url: tab.url,
    title: tab.title || '',
    ...parseMapUrl(tab.url),
  };
  try {
    const response = await browser.tabs.sendMessage(tab.id, { type: 'GET_MAP_CONTEXT' });
    if (response?.ok && response.context) context = response.context;
  } catch {
    // content script ainda não injetado: usa os dados da URL
  }
  return { tab, context };
}

async function captureActiveMap(): Promise<{
  dataUrl: string;
  mimeType: 'image/png';
  width: number;
  height: number;
  context: MapContext;
}> {
  const { tab, context } = await activeMapContext();
  // tabs.captureTab (Firefox) captura a aba pelo id e aceita rect em CSS px,
  // sem depender do grant transitório do activeTab exigido por captureVisibleTab.
  let full: string;
  let alreadyCropped = false;
  if (typeof browser.tabs.captureTab === 'function') {
    const options: Record<string, unknown> = { format: 'png' };
    if (context.rect && context.rect.width > 0 && context.rect.height > 0) {
      options.rect = context.rect;
      alreadyCropped = true;
    }
    full = await browser.tabs.captureTab(tab.id, options);
  } else {
    full = await browser.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
  }
  const cropped = await cropMapCapture(full, context, alreadyCropped);
  return { ...cropped, mimeType: 'image/png', context };
}

browser.runtime.onInstalled.addListener(async () => {
  const settings = await getSettings();
  await saveSettings({});
  await updateBadge(settings);
});

browser.runtime.onStartup.addListener(async () => {
  await updateBadge(await getSettings());
});

browser.action.onClicked.addListener(async () => {
  try {
    await browser.sidebarAction.open();
  } catch (error) {
    console.error('Falha ao abrir barra lateral:', error);
  }
});

browser.runtime.onMessage.addListener((msg: any) => {
  if (!msg || typeof msg.type !== 'string' || msg.type === 'MAP_CONTEXT_CHANGED') return undefined;

  const handle = async () => {
    switch (msg.type) {
      case 'MAP_PAGE_UPDATE': {
        // content script do Google Maps → retransmite para a barra lateral e opções
        await browser.runtime.sendMessage({
          type: 'MAP_CONTEXT_CHANGED',
          context: msg.context,
        }).catch(() => {});
        return { ok: true };
      }
      case 'GET_MAP_CONTEXT': {
        const { context } = await activeMapContext();
        return { ok: true, context };
      }
      case 'CAPTURE_MAP': {
        const capture = await captureActiveMap();
        return { ok: true, capture };
      }
      case 'GET_SETTINGS':
        return { ok: true, settings: await getSettings() };
      case 'SAVE_SETTINGS':
        return { ok: true, settings: await saveSettings(msg.settings ?? {}) };
      case 'NEW_SESSION':
        return { ok: true, settings: await saveSettings({ sessionId: makeSessionId() }) };
      case 'GET_MODELS': {
        const settings = await getSettings();
        const models = await getCatalog(settings, !!msg.refresh);
        return { ok: true, models, settings };
      }
      case 'TEST_CONNECTION': {
        const settings = await saveSettings(msg.settings ?? {});
        const model = await resolveModel(settings, msg.modelId);
        let text = '';
        await sendChat({
          apiKey: settings.apiKey,
          baseUrl: settings.baseUrl,
          model,
          protocol: model.protocol,
          protocolBaseUrl: model.protocolBaseUrl,
          sessionId: settings.sessionId,
          system: 'Responda exatamente: OK',
          messages: [{ role: 'user', text: 'teste' }],
          maxTokens: 32,
          onDelta: (chunk) => { text += chunk; },
        });
        return { ok: true, text: text.trim(), model: model.id, protocol: model.protocol };
      }
      default:
        return { ok: false, error: `Mensagem desconhecida: ${msg.type}` };
    }
  };

  return handle().catch((error) => ({ ok: false, error: serializeError(error) }));
});

// Streaming via porta de longa duração (runtime.sendMessage não suporta múltiplos chunks).
browser.runtime.onConnect.addListener((port: any) => {
  if (port.name !== 'geo-chat') return;

  port.onMessage.addListener(async (msg: any) => {
    if (!msg || msg.type !== 'CHAT') return;
    try {
      const settings = await getSettings();
      const model = await resolveModel(settings, msg.modelId);
      let messages = (msg.messages ?? []) as ChatTurn[];
      const sources: WebSource[] = [];
      // 1 rodada quando pesquisa web está desligada; até 3 (2 pesquisas + final) quando ligada.
      const maxRounds = settings.webSearch === false ? 1 : 3;

      for (let round = 0; round < maxRounds; round++) {
        if (round > 0) port.postMessage({ type: 'CLEAR' });
        const canResearch = settings.webSearch !== false && round < maxRounds - 1;
        let full = '';

        await sendChat({
          apiKey: settings.apiKey,
          baseUrl: settings.baseUrl,
          model,
          protocol: model.protocol,
          protocolBaseUrl: model.protocolBaseUrl,
          sessionId: settings.sessionId,
          system: String(msg.system ?? ''),
          messages,
          maxTokens: settings.maxTokens,
          onDelta: (delta) => {
            full += delta;
            if (!canResearch) port.postMessage({ type: 'DELTA', delta });
          },
          onStatus: (status) => port.postMessage({ type: 'STATUS', status }),
        });

        const searches = canResearch ? extractWebSearches(full) : [];
        if (searches.length === 0) {
          port.postMessage({
            type: 'DONE',
            model: model.id,
            protocol: model.protocol,
            sources,
          });
          return;
        }

        port.postMessage({
          type: 'STATUS',
          status: `Pesquisando na web: ${searches[0]}...`,
        });
        const research = await researchWeb(searches);
        sources.push(...research.sources);
        messages = [
          ...messages,
          { role: 'assistant', text: stripWebSearches(full) },
          {
            role: 'user',
            text: `Resultados reais de pesquisa na web (cite como [1], [2], ...):\n${research.formatted}\n\n` +
              'Regras de acurácia: confirme ou corrija sua hipótese comparando as fontes com as pistas visuais; ' +
              'se houver contradição ou falta de confirmação, declare a incerteza e use SUGGESTIONS em vez de advinhar. ' +
              'Agora produza a resposta final com as citações, a diretiva de mapa adequada e ANNOTATIONS quando houver imagem.',
          },
        ];
      }
      port.postMessage({ type: 'DONE', model: model.id, protocol: model.protocol, sources });
    } catch (error) {
      port.postMessage({ type: 'ERROR', error: serializeError(error) });
    }
  });
});
