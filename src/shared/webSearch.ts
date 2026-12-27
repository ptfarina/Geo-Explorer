export interface WebSource {
  uri: string;
  title: string;
  snippet: string;
  provider: 'wikipedia' | 'nominatim' | 'duckduckgo';
}

export interface ResearchResult {
  sources: WebSource[];
  formatted: string;
  queries: string[];
}

function safeJson(value: unknown): any {
  return value ?? null;
}

function stripHtml(text: string): string {
  return text
    .replace(/<[^>]*>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchJson(url: string, fetchImpl: typeof fetch): Promise<any> {
  const r = await fetchImpl(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

async function wikipedia(query: string, lang: string, fetchImpl: typeof fetch): Promise<WebSource[]> {
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=3&format=json&origin=*`;
  const data = safeJson(await fetchJson(url, fetchImpl));
  return (data?.query?.search ?? []).map((item: any) => ({
    uri: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(String(item.title || '').replace(/ /g, '_'))}`,
    title: String(item.title || ''),
    snippet: stripHtml(String(item.snippet || '')),
    provider: 'wikipedia' as const,
  })).filter((s: WebSource) => s.title);
}

async function nominatim(query: string, fetchImpl: typeof fetch): Promise<WebSource[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(query)}&limit=2&addressdetails=1`;
  const data = safeJson(await fetchJson(url, fetchImpl));
  if (!Array.isArray(data)) return [];
  return data.map((item: any) => {
    const addr = item.address ?? {};
    const title = [addr.road || addr.tourism || addr.amenity, addr.city || addr.town || addr.village, addr.state, addr.country]
      .filter(Boolean).join(', ') || String(item.display_name || query);
    return {
      uri: String(item.referer || `https://www.openstreetmap.org/?mlat=${item.lat}&mlon=${item.lon}#map=16/${item.lat}/${item.lon}`),
      title,
      snippet: `${title} — coordenadas ${Number(item.lat).toFixed(5)}, ${Number(item.lon).toFixed(5)}; tipo: ${item.type || 'local'}; ${item.display_name || ''}`.slice(0, 320),
      provider: 'nominatim' as const,
    };
  });
}

function parseDuckDuckGoLite(html: string): WebSource[] {
  const results: WebSource[] = [];
  // Formato do lite.duckduckgo.com: link resultado + <td class="result-snippet">
  const rows = html.split(/<tr[^>]*>/i);
  for (const row of rows) {
    const link = row.match(/<a[^>]+class="result-link"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!link) continue;
    const uri = link[1].startsWith('//') ? `https:${link[1]}` : link[1];
    const title = stripHtml(link[2]);
    const snip = row.match(/class="result-snippet"[^>]*>([\s\S]*?)<\/td>/i);
    results.push({ uri, title, snippet: snip ? stripHtml(snip[1]) : '', provider: 'duckduckgo' });
    if (results.length >= 4) break;
  }
  return results;
}

async function duckDuckGo(query: string, fetchImpl: typeof fetch): Promise<WebSource[]> {
  const url = `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`;
  const r = await fetchImpl(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const html = await r.text();
  return parseDuckDuckGoLite(html);
}

function dedupe(sources: WebSource[]): WebSource[] {
  const seen = new Set<string>();
  const out: WebSource[] = [];
  for (const s of sources) {
    const key = s.uri.replace(/^https?:\/\/(www\.)?/, '').toLowerCase();
    if (!s.title || seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

/** Pesquisa multi-fonte sem chave de API para confirmar locais e fatos com fontes citáveis. */
export async function researchWeb(
  queries: string[],
  fetchImpl: typeof fetch = fetch,
): Promise<ResearchResult> {
  const cleanQueries = queries.map((q) => q.trim()).filter(Boolean).slice(0, 3);
  const tasks: Promise<WebSource[]>[] = [];

  for (const q of cleanQueries) {
    tasks.push(wikipedia(q, 'pt', fetchImpl));
    tasks.push(wikipedia(q, 'en', fetchImpl));
    tasks.push(nominatim(q, fetchImpl));
    tasks.push(duckDuckGo(q, fetchImpl));
  }

  const settled = await Promise.allSettled(tasks);
  const all = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  const sources = dedupe(all).slice(0, 8);

  const formatted = sources.length === 0
    ? 'Nenhum resultado verificável retornado pelas fontes de pesquisa.'
    : sources.map((s, i) =>
      `[${i + 1}] ${s.title} (${s.provider})\n${s.snippet}\nURL: ${s.uri}`,
    ).join('\n\n');

  return { sources, formatted, queries: cleanQueries };
}
