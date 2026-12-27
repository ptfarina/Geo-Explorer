import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAnnotation, parseAnnotations, resolveColor, stripAnnotations } from './annotations';

test('parseia ANNOTATIONS com formas, cores e rótulos', () => {
  const raw = 'Local identificado.\nMAP_QUERY: Eiffel Tower\nANNOTATIONS: [{"type":"circle","x":0.42,"y":0.31,"r":0.07,"color":"red","label":"Torre"},{"type":"rect","x":0.1,"y":0.55,"w":0.2,"h":0.12,"color":"#00ff00"},{"type":"line","x1":0.2,"y1":0.7,"x2":0.6,"y2":0.5,"color":"cyan"},{"type":"text","x":0.05,"y":0.05,"text":"Vista sul","color":"yellow"}]';
  const shapes = parseAnnotations(raw);
  assert.equal(shapes.length, 4);
  assert.deepEqual(shapes[0], { type: 'circle', x: 0.42, y: 0.31, r: 0.07, color: '#ef4444', label: 'Torre', width: undefined });
  assert.equal(shapes[1].color, '#00ff00');
  assert.equal(shapes[2].type, 'line');
  assert.equal(shapes[3].type, 'text');
  assert.equal(stripAnnotations(raw).includes('ANNOTATIONS'), false);
  assert.match(stripAnnotations(raw), /MAP_QUERY: Eiffel Tower/);
});

test('normaliza percentuais, clamp e descarta formas inválidas', () => {
  assert.deepEqual(normalizeAnnotation({ type: 'rect', x: 10, y: 20, w: 30, h: 25 }), {
    type: 'rect', x: 0.1, y: 0.2, w: 0.3, h: 0.25, color: '#ef4444', label: undefined, width: undefined,
  });
  assert.equal(normalizeAnnotation({ type: 'circle', x: 2, y: -1, r: 0.1 }), null);
  assert.equal(normalizeAnnotation({ type: 'unknown', x: 0.5, y: 0.5 }), null);
  assert.equal(resolveColor('purple'), '#a855f7');
  assert.equal(resolveColor('not-a-color'), '#ef4444');
});

test('resposta sem ANNOTATIONS devolve lista vazia', () => {
  assert.deepEqual(parseAnnotations('Sem anotações aqui.'), []);
  assert.equal(stripAnnotations('Sem anotações aqui.'), 'Sem anotações aqui.');
});
