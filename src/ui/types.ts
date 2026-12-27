import type { MapConfig } from '../shared/directives';

export interface GroundingChunk {
  uri: string;
  title: string;
  type: 'web' | 'maps';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  content: string;
  image?: string;
  status?: string;
  mapSuggestions?: string[];
  notice?: string;
}

export type { MapConfig };
