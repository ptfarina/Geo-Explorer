import type { AnnotationShape } from '../shared/annotations';
import type { MapConfig } from '../shared/directives';
import type { MapContext } from '../shared/mapContext';
import type { WebSource } from '../shared/webSearch';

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
  annotations?: AnnotationShape[];
  sources?: WebSource[];
}

export interface Attachment {
  mimeType: string;
  data: string;
  preview: string;
  source: 'file' | 'map';
  context?: MapContext;
}

export type { MapConfig, MapContext, AnnotationShape, WebSource };
