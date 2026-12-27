import type { CatalogModel } from '../api/models';
import type { Settings } from '../api/types';
import type { MapContext } from '../shared/mapContext';
import type { WebSource } from '../shared/webSearch';

export interface MapCapture {
  dataUrl: string;
  mimeType: 'image/png';
  width: number;
  height: number;
  context: MapContext;
}

declare const browser: any;

export interface BridgeErrorData {
  status?: number;
  message?: string;
}

export class BridgeError extends Error {
  constructor(public readonly data: BridgeErrorData) {
    super(data.message || 'Erro na extensão');
    this.name = 'BridgeError';
  }
}

function check<T>(response: any): T {
  if (!response) throw new BridgeError({ message: 'Sem resposta do background' });
  if (response.ok === false) {
    const e = response.error;
    throw new BridgeError(typeof e === 'string' ? { message: e } : (e ?? {}));
  }
  return response as T;
}

export const bridge = {
  getSettings: () => send<{ settings: Settings }>({ type: 'GET_SETTINGS' }),
  saveSettings: (settings: Partial<Settings>) =>
    send<{ settings: Settings }>({ type: 'SAVE_SETTINGS', settings }),
  newSession: () => send<{ settings: Settings }>({ type: 'NEW_SESSION' }),
  getModels: (refresh = false) =>
    send<{ models: CatalogModel[]; settings: Settings }>({ type: 'GET_MODELS', refresh }),
  testConnection: (settings?: Partial<Settings>, modelId?: string) =>
    send<{ ok: true; text: string; model: string; protocol: string }>({
      type: 'TEST_CONNECTION',
      settings,
      modelId,
    }),
  openOptions: () => browser.runtime.openOptionsPage(),
  getMapContext: () => send<{ context: MapContext }>({ type: 'GET_MAP_CONTEXT' }),
  ensureCapturePermission: () =>
    browser.permissions.request({ origins: ['<all_urls>'] }).catch(() => false),
  captureMap: () => send<{ capture: MapCapture }>({ type: 'CAPTURE_MAP' }),
  onMapContextChanged: (cb: (context: MapContext) => void) => {
    const listener = (msg: any) => {
      if (msg?.type === 'MAP_CONTEXT_CHANGED' && msg.context) cb(msg.context);
    };
    browser.runtime.onMessage.addListener(listener);
    return () => browser.runtime.onMessage.removeListener(listener);
  },
};

function send<T>(message: unknown): Promise<T> {
  return browser.runtime.sendMessage(message).then(check<T>);
}

export interface ChatPort {
  send(payload: {
    system: string;
    messages: { role: 'user' | 'assistant'; text: string; image?: { mimeType: string; data: string } }[];
    modelId?: string;
  }): void;
  onDelta: (cb: (delta: string) => void) => void;
  onStatus: (cb: (status: string) => void) => void;
  onClear: (cb: () => void) => void;
  onDone: (cb: (meta: { model: string; protocol: string; sources?: WebSource[] }) => void) => void;
  onError: (cb: (error: BridgeError) => void) => void;
  disconnect: () => void;
}

export function connectChat(): ChatPort {
  const port = browser.runtime.connect({ name: 'geo-chat' });
  const handlers = {
    delta: (_: string) => {},
    status: (_: string) => {},
    clear: () => {},
    done: (_: { model: string; protocol: string; sources?: WebSource[] }) => {},
    error: (_: BridgeError) => {},
  };

  port.onMessage.addListener((msg: any) => {
    switch (msg?.type) {
      case 'DELTA':
        handlers.delta(msg.delta);
        break;
      case 'STATUS':
        handlers.status(msg.status);
        break;
      case 'CLEAR':
        handlers.clear();
        break;
      case 'DONE':
        handlers.done({ model: msg.model, protocol: msg.protocol, sources: msg.sources });
        break;
      case 'ERROR':
        handlers.error(new BridgeError(msg.error ?? {}));
        break;
    }
  });

  return {
    send: (payload) => port.postMessage({ type: 'CHAT', ...payload }),
    onDelta: (cb) => { handlers.delta = cb; },
    onStatus: (cb) => { handlers.status = cb; },
    onClear: (cb) => { handlers.clear = cb; },
    onDone: (cb) => { handlers.done = cb; },
    onError: (cb) => { handlers.error = cb; },
    disconnect: () => port.disconnect(),
  };
}
