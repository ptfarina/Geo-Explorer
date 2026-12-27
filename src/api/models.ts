import { ApiError, type GoModel, type Protocol } from './types';

export const DEFAULT_BASE_URL = 'https://opencode.ai/inference/go';
export const MODELS_PATH = '/v1/models';

const SUPPORTED_PROTOCOLS: Protocol[] = [
  'chat-completions',
  'responses',
  'messages',
  'generate-content',
  'interactions',
];

const NON_CHAT_PROTOCOLS = new Set(['embeddings', 'systemone', 'decisions']);

export interface CatalogModel extends GoModel {
  protocol: Protocol;
  protocolBaseUrl: string;
  vision: boolean;
}

export function normalizeBaseUrl(baseUrl: string): string {
  return (baseUrl || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
}

export function modelsUrl(baseUrl: string): string {
  return `${normalizeBaseUrl(baseUrl)}${MODELS_PATH}`;
}

export function isSupportedProtocol(name: string | undefined): name is Protocol {
  return !!name && (SUPPORTED_PROTOCOLS as string[]).includes(name);
}

/**
 * Escolhe o protocolo de conversação anunciado pelo catálogo /v1/models.
 * "interactions" (Google) é mapeado para "generate-content" quando este está disponível,
 * por ser o caminho mais estável para multimodalidade neste cliente.
 */
export function resolveProtocol(model: GoModel): Protocol | undefined {
  if (isSupportedProtocol(model.recommended_api) && model.recommended_api !== 'interactions') {
    return model.recommended_api;
  }
  for (const name of SUPPORTED_PROTOCOLS) {
    if (model.api?.[name]) return name;
  }
  return undefined;
}

export function resolveProtocolBaseUrl(
  model: GoModel,
  protocol: Protocol,
  baseUrl: string,
): string {
  const declared = model.api?.[protocol]?.base_url;
  if (declared) return declared.replace(/\/+$/, '');
  const root = normalizeBaseUrl(baseUrl);
  if (protocol === 'messages') return `${root}/anthropic/v1`;
  if (protocol === 'generate-content' || protocol === 'interactions') {
    return `${root}/google/v1beta`;
  }
  return `${root}/openai/v1`;
}

export function supportsVision(model: GoModel): boolean {
  return (model.modalities?.input ?? []).some((m) => m.startsWith('image/'));
}

export function toChatModels(raw: GoModel[], baseUrl: string): CatalogModel[] {
  return raw
    .filter((m) => {
      const protocol = resolveProtocol(m);
      if (!protocol || NON_CHAT_PROTOCOLS.has(protocol)) return false;
      if (m.recommended_api && NON_CHAT_PROTOCOLS.has(m.recommended_api)) return false;
      const output = m.modalities?.output;
      return !output || output.includes('text');
    })
    .map((m) => {
      const protocol = resolveProtocol(m)!;
      return {
        ...m,
        protocol,
        protocolBaseUrl: resolveProtocolBaseUrl(m, protocol, baseUrl),
        vision: supportsVision(m),
      };
    });
}

export async function fetchModelCatalog(
  baseUrl: string,
  apiKey?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<CatalogModel[]> {
  const headers: Record<string, string> = {};
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const response = await fetchImpl(modelsUrl(baseUrl), { headers });
  if (!response.ok) {
    throw new ApiError(response.status, `Falha ao carregar modelos (HTTP ${response.status})`);
  }
  const payload = (await response.json()) as { data?: GoModel[] } | GoModel[];
  const list = Array.isArray(payload) ? payload : (payload.data ?? []);
  return toChatModels(list, baseUrl);
}
