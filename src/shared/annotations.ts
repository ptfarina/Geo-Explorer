export type AnnotationShape =
  | { type: 'circle'; x: number; y: number; r: number; color?: string; label?: string; width?: number }
  | { type: 'rect'; x: number; y: number; w: number; h: number; color?: string; label?: string; width?: number }
  | { type: 'line'; x1: number; y1: number; x2: number; y2: number; color?: string; label?: string; width?: number }
  | { type: 'text'; x: number; y: number; text: string; color?: string; size?: number };

export const ANNOTATION_COLORS: Record<string, string> = {
  red: '#ef4444',
  green: '#22c55e',
  blue: '#3b82f6',
  yellow: '#eab308',
  orange: '#f97316',
  purple: '#a855f7',
  cyan: '#06b6d4',
  pink: '#ec4899',
  white: '#ffffff',
  black: '#111827',
};

const DEFAULT_COLOR = '#ef4444';
const HEX = /^#[0-9a-fA-F]{3,8}$/;

export function resolveColor(color: unknown): string {
  if (typeof color !== 'string') return DEFAULT_COLOR;
  const key = color.trim().toLowerCase();
  if (HEX.test(key)) return key;
  return ANNOTATION_COLORS[key] ?? DEFAULT_COLOR;
}

function clamp01(n: unknown): number {
  const v = typeof n === 'number' ? n : Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function pos(n: unknown): number {
  const v = typeof n === 'number' ? n : Number(n);
  if (!Number.isFinite(v) || v < 0 || v > 100) return NaN;
  // aceita 0..1 (preferido) ou 0..100 (percentual)
  return v > 1 ? v / 100 : v;
}

function extractJson(text: string): string | null {
  const start = text.indexOf('[');
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === '[') depth++;
    else if (c === ']') {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

export function normalizeAnnotation(raw: any): AnnotationShape | null {
  if (!raw || typeof raw !== 'object') return null;
  const type = String(raw.type ?? '').toLowerCase();
  const color = resolveColor(raw.color);

  if (type === 'circle' || type === 'ellipse') {
    const x = pos(raw.x ?? raw.cx);
    const y = pos(raw.y ?? raw.cy);
    const r = Math.abs(Number(raw.r ?? raw.radius));
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(r) || r <= 0) return null;
    return {
      type: 'circle',
      x: clamp01(x),
      y: clamp01(y),
      r: clamp01(r > 1 && r <= 100 ? r / 100 : r),
      color,
      label: typeof raw.label === 'string' ? raw.label.slice(0, 120) : undefined,
      width: Number(raw.width) > 0 ? Number(raw.width) : undefined,
    };
  }

  if (type === 'rect' || type === 'rectangle' || type === 'box') {
    const x = pos(raw.x);
    const y = pos(raw.y);
    const w = Number(raw.w ?? raw.width);
    const h = Number(raw.h ?? raw.height);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
    return {
      type: 'rect',
      x: clamp01(x),
      y: clamp01(y),
      w: clamp01(w > 1 && w <= 100 ? w / 100 : w),
      h: clamp01(h > 1 && h <= 100 ? h / 100 : h),
      color,
      label: typeof raw.label === 'string' ? raw.label.slice(0, 120) : undefined,
      width: Number(raw.strokeWidth) > 0 ? Number(raw.strokeWidth) : undefined,
    };
  }

  if (type === 'line' || type === 'arrow') {
    const x1 = pos(raw.x1);
    const y1 = pos(raw.y1);
    const x2 = pos(raw.x2);
    const y2 = pos(raw.y2);
    if (![x1, y1, x2, y2].every(Number.isFinite)) return null;
    return {
      type: 'line',
      x1: clamp01(x1),
      y1: clamp01(y1),
      x2: clamp01(x2),
      y2: clamp01(y2),
      color,
      label: typeof raw.label === 'string' ? raw.label.slice(0, 120) : undefined,
      width: Number(raw.width) > 0 ? Number(raw.width) : undefined,
    };
  }

  if (type === 'text' || type === 'label') {
    const x = pos(raw.x);
    const y = pos(raw.y);
    const text = typeof raw.text === 'string' ? raw.text : typeof raw.label === 'string' ? raw.label : '';
    if (!Number.isFinite(x) || !Number.isFinite(y) || !text.trim()) return null;
    return {
      type: 'text',
      x: clamp01(x),
      y: clamp01(y),
      text: text.slice(0, 160),
      color,
      size: Number(raw.size) > 0 ? Number(raw.size) : undefined,
    };
  }

  return null;
}

/** Extrai o bloco ANNOTATIONS: [...] do final da resposta do modelo. */
export function parseAnnotations(text: string): AnnotationShape[] {
  const match = text.match(/ANNOTATIONS\s*:/i);
  if (!match || match.index === undefined) return [];
  const tail = text.slice(match.index + match[0].length);
  const json = extractJson(tail);
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 24).map(normalizeAnnotation).filter((a): a is AnnotationShape => a !== null);
  } catch {
    return [];
  }
}

export function stripAnnotations(text: string): string {
  const match = text.match(/ANNOTATIONS\s*:/i);
  if (!match || match.index === undefined) return text.trim();
  return text.slice(0, match.index).trim();
}
