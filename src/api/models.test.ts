import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchModelCatalog, resolveProtocol, toChatModels } from './models';
import type { GoModel } from './types';

const catalog: GoModel[] = [
  {
    id: 'hy4-flash',
    recommended_api: 'chat-completions',
    api: { 'chat-completions': { base_url: 'https://opencode.ai/inference/go/openai/v1' } },
    modalities: { input: ['text', 'image/jpeg'], output: ['text'] },
  },
  {
    id: 'gpt-6-luna',
    recommended_api: 'responses',
    api: { responses: { base_url: 'https://opencode.ai/inference/go/openai/v1' } },
    modalities: { input: ['text', 'image/png'], output: ['text'] },
  },
  {
    id: 'qwen3.8-max',
    recommended_api: 'messages',
    api: { messages: { base_url: 'https://opencode.ai/inference/go/anthropic/v1' } },
    modalities: { input: ['text'], output: ['text'] },
  },
  {
    id: 'gemini-4-argon',
    recommended_api: 'interactions',
    api: {
      interactions: { base_url: 'https://opencode.ai/inference/go/google/v1beta' },
      'generate-content': { base_url: 'https://opencode.ai/inference/go/google/v1beta' },
    },
    modalities: { input: ['text', 'image/png'], output: ['text'] },
  },
  {
    id: 'text-embedding-3-small',
    recommended_api: 'embeddings',
    api: { embeddings: { base_url: 'https://opencode.ai/inference/go/openai/v1' } },
    modalities: { input: ['text'], output: ['embedding'] },
  },
  {
    id: 'jev-1.14',
    recommended_api: 'systemone',
    api: { systemone: { base_url: 'https://opencode.ai/inference/go/systemone/v1' } },
    modalities: { input: ['text'], output: ['decision'] },
  },
];

test('catálogo mantém apenas modelos de conversa e resolve protocolos', () => {
  const models = toChatModels(catalog, 'https://opencode.ai/inference/go');
  assert.deepEqual(models.map((m) => m.id), ['hy4-flash', 'gpt-6-luna', 'qwen3.8-max', 'gemini-4-argon']);
  assert.equal(models[0].protocol, 'chat-completions');
  assert.equal(models[0].vision, true);
  assert.equal(models[1].protocol, 'responses');
  assert.equal(models[2].protocol, 'messages');
  assert.equal(models[2].vision, false);
  assert.equal(models[3].protocol, 'generate-content');
  assert.equal(models[3].protocolBaseUrl, 'https://opencode.ai/inference/go/google/v1beta');
});

test('resolveProtocol prioriza recommended_api suportado', () => {
  assert.equal(resolveProtocol(catalog[0]), 'chat-completions');
  assert.equal(resolveProtocol(catalog[3]), 'generate-content');
  assert.equal(resolveProtocol({ id: 'x' }), undefined);
});

test('fetchModelCatalog usa /v1/models e aceita {data:[...]}', async () => {
  let called = '';
  const fakeFetch = (async (url: string) => {
    called = url;
    return new Response(JSON.stringify({ data: catalog }), { status: 200 });
  }) as unknown as typeof fetch;

  const models = await fetchModelCatalog('https://opencode.ai/inference/go/', undefined, fakeFetch);
  assert.equal(called, 'https://opencode.ai/inference/go/v1/models');
  assert.equal(models.length, 4);
});
