import test from 'node:test';
import assert from 'node:assert/strict';
import { sendChat } from './opencode';
import { ApiError, type ChatRequest } from './types';

function sse(body: string): Response {
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

function baseReq(overrides: Partial<ChatRequest> = {}): ChatRequest {
  return {
    apiKey: 'oc_sk_test',
    baseUrl: 'https://opencode.ai/inference/go',
    model: { id: 'test-model', modalities: { input: ['text', 'image/png'], output: ['text'] }, limit: { output: 8192 } },
    protocol: 'chat-completions',
    protocolBaseUrl: 'https://opencode.ai/inference/go/openai/v1',
    sessionId: 'ses_test',
    system: 'You are Geo Explorer',
    messages: [{ role: 'user', text: 'Onde é isto?', image: { mimeType: 'image/png', data: 'AAAA' } }],
    maxTokens: 256,
    onDelta: () => {},
    ...overrides,
  };
}

test('chat-completions envia header de sessão, imagem e acumula deltas', async () => {
  let url = '';
  let body: any;
  let headers: any;
  const fakeFetch = (async (u: string, init: any) => {
    url = u;
    headers = init.headers;
    body = JSON.parse(init.body);
    return sse(
      'data: {"choices":[{"delta":{"reasoning_content":"pistas"}}]}\n\n' +
      'data: {"choices":[{"delta":{"content":"Paris"}}]}\n\n' +
      'data: {"choices":[{"delta":{"content":", França"}}]}\n\n' +
      'data: [DONE]\n\n',
    );
  }) as unknown as typeof fetch;

  let text = '';
  let status = '';
  const original = globalThis.fetch;
  globalThis.fetch = fakeFetch;
  try {
    text = '';
    await sendChat(baseReq({ onDelta: (d) => { text += d; }, onStatus: (s) => { status = s; } }));
  } finally {
    globalThis.fetch = original;
  }

  assert.equal(url, 'https://opencode.ai/inference/go/openai/v1/chat/completions');
  assert.equal(headers.Authorization, 'Bearer oc_sk_test');
  assert.equal(headers['x-opencode-session'], 'ses_test');
  assert.equal(body.model, 'test-model');
  assert.equal(body.messages[0].role, 'system');
  assert.deepEqual(body.messages[1].content[1], {
    type: 'image_url',
    image_url: { url: 'data:image/png;base64,AAAA' },
  });
  assert.equal(text, 'Paris, França');
  assert.equal(status, 'Analisando pistas...');
});

test('responses usa instructions/input e lê response.output_text.delta', async () => {
  const original = globalThis.fetch;
  let body: any;
  globalThis.fetch = (async (_u: string, init: any) => {
    body = JSON.parse(init.body);
    return sse('data: {"type":"response.output_text.delta","delta":"Torre Eiffel"}\n\n');
  }) as unknown as typeof fetch;
  try {
    let text = '';
    await sendChat(baseReq({
      protocol: 'responses',
      onDelta: (d) => { text += d; },
    }));
    assert.equal(text, 'Torre Eiffel');
    assert.equal(body.instructions, 'You are Geo Explorer');
    assert.equal(body.input[0].content[1].type, 'input_image');
  } finally {
    globalThis.fetch = original;
  }
});

test('messages (Anthropic) envia bloco image base64 e lê text_delta', async () => {
  const original = globalThis.fetch;
  let body: any;
  let headers: any;
  globalThis.fetch = (async (_u: string, init: any) => {
    body = JSON.parse(init.body);
    headers = init.headers;
    return sse('data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Lisboa"}}\n\n');
  }) as unknown as typeof fetch;
  try {
    let text = '';
    await sendChat(baseReq({
      protocol: 'messages',
      protocolBaseUrl: 'https://opencode.ai/inference/go/anthropic/v1',
      onDelta: (d) => { text += d; },
    }));
    assert.equal(text, 'Lisboa');
    assert.equal(headers['anthropic-version'], '2023-06-01');
    assert.equal(body.max_tokens, 256);
    assert.deepEqual(body.messages[0].content[0].source, {
      type: 'base64',
      media_type: 'image/png',
      data: 'AAAA',
    });
  } finally {
    globalThis.fetch = original;
  }
});

test('generate-content (Google) usa inlineData e extrai parts.text', async () => {
  const original = globalThis.fetch;
  let url = '';
  let body: any;
  globalThis.fetch = (async (u: string, init: any) => {
    url = u;
    body = JSON.parse(init.body);
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'Rio de Janeiro' }, { text: ', Brasil' }] } }],
    }), { status: 200 });
  }) as unknown as typeof fetch;
  try {
    let text = '';
    await sendChat(baseReq({
      protocol: 'generate-content',
      model: { id: 'gemini-4-argon', modalities: { input: ['text', 'image/png'], output: ['text'] } },
      protocolBaseUrl: 'https://opencode.ai/inference/go/google/v1beta',
      onDelta: (d) => { text += d; },
    }));
    assert.equal(text, 'Rio de Janeiro, Brasil');
    assert.equal(url, 'https://opencode.ai/inference/go/google/v1beta/models/gemini-4-argon:generateContent');
    assert.deepEqual(body.contents[0].parts[0], { inlineData: { mimeType: 'image/png', data: 'AAAA' } });
    assert.equal(body.systemInstruction.parts[0].text, 'You are Geo Explorer');
  } finally {
    globalThis.fetch = original;
  }
});

test('erro HTTP expõe mensagem da API e exige chave', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async () => new Response(
    JSON.stringify({ error: { message: 'OpenCode Go subscription required.' } }),
    { status: 403 },
  )) as unknown as typeof fetch;
  try {
    await assert.rejects(() => sendChat(baseReq()), (err: unknown) => {
      assert.ok(err instanceof ApiError);
      assert.equal(err.status, 403);
      assert.match(err.message, /subscription required/);
      return true;
    });
  } finally {
    globalThis.fetch = original;
  }
  await assert.rejects(() => sendChat(baseReq({ apiKey: '' })), /Chave da API/);
});
