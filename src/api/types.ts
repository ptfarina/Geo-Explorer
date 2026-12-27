export interface ImageAttachment {
  mimeType: string;
  data: string; // base64 sem prefixo data:
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
  image?: ImageAttachment;
}

export type Protocol =
  | 'chat-completions'
  | 'responses'
  | 'messages'
  | 'generate-content'
  | 'interactions';

export interface GoModel {
  id: string;
  name?: string;
  description?: string;
  recommended_api?: string;
  api?: Record<string, { base_url?: string; [key: string]: unknown }>;
  modalities?: { input?: string[]; output?: string[] };
  capabilities?: Record<string, unknown>;
  limit?: { context?: number; output?: number };
}

export interface Settings {
  apiKey: string;
  baseUrl: string;
  model: string;
  maxTokens: number;
  webSearch: boolean;
  sessionId: string;
}

export interface ChatRequest {
  apiKey: string;
  baseUrl: string;
  model: GoModel;
  protocol: Protocol;
  protocolBaseUrl: string;
  sessionId: string;
  system: string;
  messages: ChatTurn[];
  maxTokens: number;
  onDelta: (text: string) => void;
  onStatus?: (status: string) => void;
}

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}
