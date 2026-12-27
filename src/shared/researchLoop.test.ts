import test from 'node:test';
import assert from 'node:assert/strict';
import { runResearchRounds, type PortEvent } from './researchLoop';
import { researchWeb } from './webSearch';

test('resposta final na rodada intermediária não é perdida', async () => {
  const events: PortEvent[] = [];
  const result = await runResearchRounds({
    webSearch: true,
    initialMessages: [{ role: 'user', text: 'Onde fica?' }],
    sendModel: async (_messages, onDelta) => {
      onDelta('Fica em Paris. ');
      onDelta('MAP_QUERY: Eiffel Tower, Paris');
    },
    emit: (e) => events.push(e),
  });
  const delta = events.filter((e) => e.type === 'DELTA').map((e) => e.delta).join('');
  assert.equal(delta, 'Fica em Paris. MAP_QUERY: Eiffel Tower, Paris');
  assert.deepEqual(result.sources, []);
  assert.equal(events.some((e) => e.type === 'CLEAR'), false);
});

test('WEB_SEARCH dispara pesquisa e transmite a resposta final com fontes', async () => {
  const events: PortEvent[] = [];
  const calls: string[][] = [];
  const result = await runResearchRounds({
    webSearch: true,
    initialMessages: [{ role: 'user', text: 'Torre Eiffel' }],
    sendModel: async (messages, onDelta) => {
      calls.push(messages.map((m) => m.text));
      if (calls.length === 1) {
        onDelta('Vou verificar.\nWEB_SEARCH:\nTorre Eiffel Paris');
      } else {
        onDelta('Confirmado [1]. MAP_QUERY: Eiffel Tower');
      }
    },
    doResearch: async () => ({
      sources: [{ uri: 'https://pt.wikipedia.org/wiki/Torre_Eiffel', title: 'Torre Eiffel', snippet: 'Paris', provider: 'wikipedia' }],
      formatted: '[1] Torre Eiffel (wikipedia)\nParis',
      queries: ['Torre Eiffel Paris'],
    }),
    emit: (e) => events.push(e),
  });
  const delta = events.filter((e) => e.type === 'DELTA').map((e) => e.delta).join('');
  assert.equal(delta, 'Confirmado [1]. MAP_QUERY: Eiffel Tower');
  assert.equal(events.filter((e) => e.type === 'CLEAR').length, 1);
  assert.equal(result.sources.length, 1);
  assert.equal(calls.length, 2);
  assert.match(calls[1][2], /Resultados reais de pesquisa/);
});

test('webSearch desligado executa exatamente uma rodada', async () => {
  let rounds = 0;
  await runResearchRounds({
    webSearch: false,
    initialMessages: [{ role: 'user', text: 'Oi' }],
    sendModel: async (_m, onDelta) => { rounds++; onDelta('Olá'); },
    doResearch: researchWeb,
    emit: () => {},
  });
  assert.equal(rounds, 1);
});
