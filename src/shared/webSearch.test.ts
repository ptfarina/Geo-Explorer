import test from 'node:test';
import assert from 'node:assert/strict';
import { extractWebSearches, stripWebSearches } from './directives';
import { researchWeb } from './webSearch';

test('extrai e remove consultas WEB_SEARCH preservando diretivas seguintes', () => {
  const text = 'Vou verificar.\nWEB_SEARCH:\nTorre Eiffel Paris\nEiffel Tower endereço\nMAP_QUERY: Eiffel Tower, Paris';
  assert.deepEqual(extractWebSearches(text), ['Torre Eiffel Paris', 'Eiffel Tower endereço']);
  const cleaned = stripWebSearches(text);
  assert.equal(cleaned.includes('WEB_SEARCH'), false);
  assert.match(cleaned, /MAP_QUERY: Eiffel Tower, Paris/);
});

test('researchWeb combina Wikipedia, Nominatim e DuckDuckGo com dedupe', async () => {
  const wiki = JSON.stringify({
    query: { search: [{ title: 'Torre Eiffel', snippet: '<span>Torre metálica em Paris</span>' }] },
  });
  const osm = JSON.stringify([{
    lat: 48.85837,
    lon: 2.294481,
    type: 'tourism',
    display_name: 'Torre Eiffel, Paris, França',
    address: { city: 'Paris', country: 'França' },
  }]);
  const ddg = '<tr><a class="result-link" href="//example.com/eiffel">Torre Eiffel oficial</a></tr><tr><td class="result-snippet">História e horários</td></tr>';

  const fakeFetch = (async (url: string) => {
    if (url.includes('wikipedia.org')) return new Response(wiki, { status: 200 });
    if (url.includes('nominatim.openstreetmap.org')) return new Response(osm, { status: 200 });
    if (url.includes('lite.duckduckgo.com')) return new Response(ddg, { status: 200 });
    return new Response('{}', { status: 404 });
  }) as unknown as typeof fetch;

  const result = await researchWeb(['Torre Eiffel'], fakeFetch);
  assert.ok(result.sources.length >= 3);
  assert.ok(result.formatted.includes('[1]'));
  assert.ok(result.formatted.includes('48.85837'));
  assert.ok(result.sources.some((s) => s.provider === 'wikipedia'));
  assert.ok(result.sources.some((s) => s.provider === 'nominatim'));
  assert.ok(result.sources.some((s) => s.provider === 'duckduckgo'));
});

test('researchWeb degrada sem lançar quando todas as fontes falham', async () => {
  const fakeFetch = (async () => new Response('', { status: 500 })) as unknown as typeof fetch;
  const result = await researchWeb(['Lugar inexistente'], fakeFetch);
  assert.deepEqual(result.sources, []);
  assert.match(result.formatted, /Nenhum resultado/);
});
