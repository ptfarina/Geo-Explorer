import { parseAnnotations, stripAnnotations, type AnnotationShape } from './annotations';

export type MapConfig =
  | { type: 'search'; query: string }
  | { type: 'directions'; origin: string; destination: string };

export interface ParsedResponse {
  displayText: string;
  mapConfig?: MapConfig;
  suggestions?: string[];
  annotations?: AnnotationShape[];
  webSearches?: string[];
}

function cleanLine(s: string): string {
  return s.replace(/`/g, '').replace(/^[\s*"']+|[\s*"']+$/g, '').trim();
}

function extractJsonObject(text: string): string | null {
  const start = text.indexOf('{');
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
    else if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

/** Extrai consultas WEB_SEARCH: uma por linha, até 3. */
export function extractWebSearches(text: string): string[] {
  const match = text.match(/WEB_SEARCH\s*:/i);
  if (!match || match.index === undefined) return [];
  const tail = text.slice(match.index + match[0].length);
  const end = tail.search(/(?:MAP_QUERY|DIRECTIONS_QUERY|SUGGESTIONS|ANNOTATIONS)\s*:/i);
  const block = end === -1 ? tail : tail.slice(0, end);
  return block
    .split('\n')
    .map((l) => cleanLine(l.replace(/^[-*•]\s*/, '').replace(/^\d+[.)]\s*/, '')))
    .filter((l) => l.length > 0 && !/^(MAP_QUERY|DIRECTIONS_QUERY|SUGGESTIONS|ANNOTATIONS)\s*:/i.test(l))
    .slice(0, 3);
}

export function stripWebSearches(text: string): string {
  const match = text.match(/WEB_SEARCH\s*:/i);
  if (!match || match.index === undefined) return text.trim();
  const start = match.index;
  const tail = text.slice(start + match[0].length);
  const end = tail.search(/(?:MAP_QUERY|DIRECTIONS_QUERY|SUGGESTIONS|ANNOTATIONS)\s*:/i);
  const cut = end === -1 ? text.length : start + match[0].length + end;
  return (text.slice(0, start) + text.slice(cut)).trim();
}

/** Interpreta as diretivas do prompt original e devolve o texto limpo para exibição. */
export function parseDirectives(response: string): ParsedResponse {
  const result = parseRaw(response);
  return { ...result, displayText: stripAnnotations(stripWebSearches(result.displayText)).trim() };
}

function parseRaw(response: string): ParsedResponse {
  const directionsIdx = response.search(/DIRECTIONS_QUERY\s*:/i);
  const mapIdx = response.search(/MAP_QUERY\s*:/i);
  const suggestionsIdx = response.search(/SUGGESTIONS\s*:/i);
  const annotations = parseAnnotations(response);
  const webSearches = extractWebSearches(response);

  let rawDisplay = response;

  if (directionsIdx !== -1) {
    const tail = response.slice(directionsIdx + 'DIRECTIONS_QUERY:'.length);
    const json = extractJsonObject(tail);
    if (json) {
      try {
        const parsed = JSON.parse(json);
        if (typeof parsed.origin === 'string' && typeof parsed.destination === 'string') {
          return {
            displayText: rawDisplay.slice(0, directionsIdx).trim(),
            mapConfig: {
              type: 'directions',
              origin: cleanLine(parsed.origin),
              destination: cleanLine(parsed.destination),
            },
            annotations,
            webSearches,
          };
        }
      } catch {
        // cai para o próximo parsing
      }
    }
  }

  if (mapIdx !== -1) {
    const tail = response.slice(mapIdx + 'MAP_QUERY:'.length);
    const line = tail.split('\n').find((l) => cleanLine(l).length > 0);
    if (line) {
      return {
        displayText: rawDisplay.slice(0, mapIdx).trim(),
        mapConfig: { type: 'search', query: cleanLine(line) },
        annotations,
        webSearches,
      };
    }
  }

  if (suggestionsIdx !== -1) {
    const tail = response.slice(suggestionsIdx + 'SUGGESTIONS:'.length);
    const lines = tail
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !/^(MAP_QUERY|DIRECTIONS_QUERY|SUGGESTIONS|ANNOTATIONS)\s*:/i.test(l))
      .map((l) => cleanLine(l.replace(/^[-*•]\s*/, '').replace(/^\d+[.)]\s*/, '')))
      .filter((l) => l.length > 0)
      .slice(0, 8);
    if (lines.length > 0) {
      return {
        displayText: rawDisplay.slice(0, suggestionsIdx).trim(),
        suggestions: lines,
        annotations,
        webSearches,
      };
    }
  }

  return { displayText: rawDisplay.trim(), annotations, webSearches };
}
