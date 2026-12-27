export type MapConfig =
  | { type: 'search'; query: string }
  | { type: 'directions'; origin: string; destination: string };

export interface ParsedResponse {
  displayText: string;
  mapConfig?: MapConfig;
  suggestions?: string[];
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

/** Interpreta as diretivas do prompt original e devolve o texto limpo para exibição. */
export function parseDirectives(response: string): ParsedResponse {
  const directionsIdx = response.search(/DIRECTIONS_QUERY\s*:/i);
  const mapIdx = response.search(/MAP_QUERY\s*:/i);
  const suggestionsIdx = response.search(/SUGGESTIONS\s*:/i);

  if (directionsIdx !== -1) {
    const tail = response.slice(directionsIdx + 'DIRECTIONS_QUERY:'.length);
    const json = extractJsonObject(tail);
    if (json) {
      try {
        const parsed = JSON.parse(json);
        if (typeof parsed.origin === 'string' && typeof parsed.destination === 'string') {
          return {
            displayText: response.slice(0, directionsIdx).trim(),
            mapConfig: {
              type: 'directions',
              origin: cleanLine(parsed.origin),
              destination: cleanLine(parsed.destination),
            },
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
        displayText: response.slice(0, mapIdx).trim(),
        mapConfig: { type: 'search', query: cleanLine(line) },
      };
    }
  }

  if (suggestionsIdx !== -1) {
    const tail = response.slice(suggestionsIdx + 'SUGGESTIONS:'.length);
    const lines = tail
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !/^(MAP_QUERY|DIRECTIONS_QUERY|SUGGESTIONS)\s*:/i.test(l))
      .map((l) => cleanLine(l.replace(/^[-*•]\s*/, '').replace(/^\d+[.)]\s*/, '')))
      .filter((l) => l.length > 0)
      .slice(0, 8);
    if (lines.length > 0) {
      return {
        displayText: response.slice(0, suggestionsIdx).trim(),
        suggestions: lines,
      };
    }
  }

  return { displayText: response.trim() };
}
