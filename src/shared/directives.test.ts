import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDirectives } from './directives';

test('MAP_QUERY captura a primeira linha e limpa o texto', () => {
  const r = parseDirectives('A Torre Eiffel fica em Paris.\nMAP_QUERY: Eiffel Tower, Paris, France\n');
  assert.equal(r.mapConfig?.type, 'search');
  assert.equal((r.mapConfig as any).query, 'Eiffel Tower, Paris, France');
  assert.equal(r.displayText, 'A Torre Eiffel fica em Paris.');
});

test('DIRECTIONS_QUERY extrai JSON com chaves extras', () => {
  const r = parseDirectives('Rota calculada.\nDIRECTIONS_QUERY: {"origin": "Louvre, Paris", "destination": "Eiffel Tower, Paris", "km": 4}');
  assert.equal(r.mapConfig?.type, 'directions');
  assert.deepEqual(r.mapConfig, {
    type: 'directions',
    origin: 'Louvre, Paris',
    destination: 'Eiffel Tower, Paris',
  });
});

test('SUGGESTIONS remove marcadores e limita resultados', () => {
  const r = parseDirectives('Há duas possibilidades:\nSUGGESTIONS:\n- Nanna Biriyani House - Dhanmondi\n2. Nanna Biriyani House - Gulshan\n`Nanna Biriyani House - Uttara`');
  assert.deepEqual(r.suggestions, [
    'Nanna Biriyani House - Dhanmondi',
    'Nanna Biriyani House - Gulshan',
    'Nanna Biriyani House - Uttara',
  ]);
  assert.equal(r.mapConfig, undefined);
});

test('sem diretiva preserva resposta conversacional', () => {
  const r = parseDirectives('São cerca de 15 minutos a pé daqui.');
  assert.equal(r.displayText, 'São cerca de 15 minutos a pé daqui.');
  assert.equal(r.mapConfig, undefined);
  assert.equal(r.suggestions, undefined);
});
