import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMapContextSummary, isGoogleMapsUrl, parseMapUrl } from './mapContext';

test('reconhece URLs do Google Maps e rejeita outras origens', () => {
  assert.equal(isGoogleMapsUrl('https://www.google.com/maps/@-23.55,-46.63,15z'), true);
  assert.equal(isGoogleMapsUrl('https://maps.google.com/maps?q=Paris'), true);
  assert.equal(isGoogleMapsUrl('https://www.google.com/search?q=maps'), false);
  assert.equal(isGoogleMapsUrl('https://example.com/maps'), false);
  assert.equal(isGoogleMapsUrl(undefined), false);
});

test('extrai coordenadas, zoom e place de URLs @ e /place/', () => {
  const at = parseMapUrl('https://www.google.com/maps/@-23.5505,-46.6333,15z');
  assert.deepEqual(at.coords, { lat: -23.5505, lon: -46.6333 });
  assert.equal(at.zoom, 15);

  const place = parseMapUrl(
    'https://www.google.com/maps/place/Torre+Eiffel/data=!4m2!3m1!1s0x0:0x1!3d48.858370!4d2.294481',
  );
  assert.equal(place.place, 'Torre Eiffel');
  assert.deepEqual(place.coords, { lat: 48.85837, lon: 2.294481 });
});

test('aceita ?q= e formata resumo do contexto', () => {
  const parsed = parseMapUrl('https://maps.google.com/maps?q=Praia+de+Copacabana');
  assert.equal(parsed.place, 'Praia de Copacabana');
  const summary = formatMapContextSummary({
    url: 'https://maps.google.com/maps?q=Praia+de+Copacabana',
    title: 'Google Maps',
    ...parsed,
  });
  assert.equal(summary, 'Praia de Copacabana');
});
