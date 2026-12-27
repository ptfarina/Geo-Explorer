import { DEFAULT_BASE_URL, fetchModelCatalog, normalizeBaseUrl, resolveProtocol, resolveProtocolBaseUrl, toChatModels, type CatalogModel } from './api/models';
import { sendChat } from './api/opencode';
import { ApiError, type ChatTurn, type GoModel, type Settings } from './api/types';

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
  if (!msg || typeof msg.type !== 'string') return undefined;

  const handle = async () => {
    switch (msg.type) {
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
      await sendChat({
        apiKey: settings.apiKey,
        baseUrl: settings.baseUrl,
        model,
        protocol: model.protocol,
        protocolBaseUrl: model.protocolBaseUrl,
        sessionId: settings.sessionId,
        system: String(msg.system ?? ''),
        messages: (msg.messages ?? []) as ChatTurn[],
        maxTokens: settings.maxTokens,
        onDelta: (delta) => port.postMessage({ type: 'DELTA', delta }),
        onStatus: (status) => port.postMessage({ type: 'STATUS', status }),
      });
      port.postMessage({ type: 'DONE', model: model.id, protocol: model.protocol });
    } catch (error) {
      port.postMessage({ type: 'ERROR', error: serializeError(error) });
    }
  });
});
