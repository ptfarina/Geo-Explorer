import { readSseData } from './sse';
import { ApiError, type ChatRequest, type ChatTurn, type ImageAttachment, type Protocol } from './types';

async function assertOk(response: Response): Promise<void> {
  if (response.ok) return;
  const raw = await response.text();
  let message = raw.slice(0, 400) || `HTTP ${response.status}`;
  try {
    const body = JSON.parse(raw);
    message =
      body?.error?.message ||
      body?.error?.error?.message ||
      body?.message ||
      message;
  } catch {
    // corpo não-JSON, mantém o texto bruto
  }
  throw new ApiError(response.status, message);
}

function commonHeaders(req: ChatRequest, extra: Record<string, string> = {}): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${req.apiKey}`,
    'x-opencode-session': req.sessionId,
    ...extra,
  };
}

function imageDataUrl(image: ImageAttachment): string {
  return `data:${image.mimeType};base64,${image.data}`;
}

function ensureWithinMaxTokens(req: ChatRequest): number {
  const ceiling = req.model.limit?.output && req.model.limit.output > 0
    ? Math.min(req.model.limit.output, 32768)
    : 8192;
  return Math.max(256, Math.min(req.maxTokens || 8192, ceiling));
}

async function chatCompletions(req: ChatRequest): Promise<void> {
  const messages = [
    { role: 'system', content: req.system },
    ...req.messages.map((m) => {
      if (!m.image) return { role: m.role, content: m.text };
      return {
        role: m.role,
        content: [
          { type: 'text', text: m.text },
          { type: 'image_url', image_url: { url: imageDataUrl(m.image) } },
        ],
      };
    }),
  ];

  const response = await fetch(`${req.protocolBaseUrl}/chat/completions`, {
    method: 'POST',
    headers: commonHeaders(req),
    body: JSON.stringify({ model: req.model.id, messages, stream: true }),
  });
  await assertOk(response);

  for await (const data of readSseData(response)) {
    if (data === '[DONE]') break;
    let chunk: any;
    try {
      chunk = JSON.parse(data);
    } catch {
      continue;
    }
    if (chunk.error) throw new ApiError(500, chunk.error.message || 'Erro no stream');
    const delta = chunk.choices?.[0]?.delta;
    if (delta?.reasoning_content || delta?.reasoning_details) {
      req.onStatus?.('Analisando pistas...');
    }
    if (typeof delta?.content === 'string' && delta.content) {
      req.onDelta(delta.content);
    }
  }
}

async function responses(req: ChatRequest): Promise<void> {
  const input = req.messages.map((m) => {
    if (!m.image) return { role: m.role, content: m.text };
    return {
      role: m.role,
      content: [
        { type: 'input_text', text: m.text },
        { type: 'input_image', image_url: imageDataUrl(m.image) },
      ],
    };
  });

  const response = await fetch(`${req.protocolBaseUrl}/responses`, {
    method: 'POST',
    headers: commonHeaders(req),
    body: JSON.stringify({
      model: req.model.id,
      instructions: req.system,
      input,
      stream: true,
    }),
  });
  await assertOk(response);

  for await (const data of readSseData(response)) {
    if (data === '[DONE]') break;
    let event: any;
    try {
      event = JSON.parse(data);
    } catch {
      continue;
    }
    if (event.type === 'error') {
      throw new ApiError(500, event.error?.message || event.message || 'Erro no stream');
    }
    if (event.type === 'response.output_text.delta' && typeof event.delta === 'string') {
      req.onDelta(event.delta);
    } else if (event.type === 'response.reasoning_summary_text.delta') {
      req.onStatus?.('Analisando pistas...');
    } else if (event.type === 'response.completed' && !event.delta) {
      // alguns proxies não emitem deltas; usa o texto final do output
      const text = (event.response?.output ?? [])
        .flatMap((item: any) => item.content ?? [])
        .filter((part: any) => part.type === 'output_text' && typeof part.text === 'string')
        .map((part: any) => part.text)
        .join('');
      if (text) req.onDelta(text);
    }
  }
}

async function messages(req: ChatRequest): Promise<void> {
  const contentOf = (m: ChatTurn) => {
    const blocks: any[] = [{ type: 'text', text: m.text || ' ' }];
    if (m.image) {
      blocks.unshift({
        type: 'image',
        source: {
          type: 'base64',
          media_type: m.image.mimeType,
          data: m.image.data,
        },
      });
    }
    return blocks;
  };

  const response = await fetch(`${req.protocolBaseUrl}/messages`, {
    method: 'POST',
    headers: commonHeaders(req, { 'anthropic-version': '2023-06-01' }),
    body: JSON.stringify({
      model: req.model.id,
      max_tokens: ensureWithinMaxTokens(req),
      system: req.system,
      messages: req.messages.map((m) => ({ role: m.role, content: contentOf(m) })),
      stream: true,
    }),
  });
  await assertOk(response);

  for await (const data of readSseData(response)) {
    let event: any;
    try {
      event = JSON.parse(data);
    } catch {
      continue;
    }
    if (event.type === 'error') {
      throw new ApiError(500, event.error?.message || 'Erro no stream');
    }
    if (
      event.type === 'content_block_delta' &&
      event.delta?.type === 'text_delta' &&
      typeof event.delta.text === 'string'
    ) {
      req.onDelta(event.delta.text);
    } else if (event.type === 'message_start' || event.type === 'thinking_delta') {
      req.onStatus?.('Analisando pistas...');
    }
  }
}

async function generateContent(req: ChatRequest): Promise<void> {
  const contents = req.messages.map((m) => {
    const parts: any[] = [];
    if (m.image) {
      parts.push({ inlineData: { mimeType: m.image.mimeType, data: m.image.data } });
    }
    parts.push({ text: m.text || ' ' });
    return { role: m.role === 'assistant' ? 'model' : 'user', parts };
  });

  const response = await fetch(
    `${req.protocolBaseUrl}/models/${encodeURIComponent(req.model.id)}:generateContent`,
    {
      method: 'POST',
      headers: commonHeaders(req),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: req.system }] },
        contents,
        generationConfig: { maxOutputTokens: ensureWithinMaxTokens(req) },
      }),
    },
  );
  await assertOk(response);

  const body: any = await response.json();
  if (body.promptFeedback?.blockReason) {
    throw new ApiError(400, `Requisição bloqueada: ${body.promptFeedback.blockReason}`);
  }
  const parts = body.candidates?.[0]?.content?.parts ?? [];
  const text = parts
    .map((p: any) => (typeof p.text === 'string' ? p.text : ''))
    .join('');
  if (text) req.onDelta(text);
}

export async function sendChat(req: ChatRequest): Promise<void> {
  if (!req.apiKey) {
    throw new ApiError(401, 'Chave da API não configurada. Abra as Configurações e informe sua chave do Opencode Go.');
  }
  if (!req.model.id) {
    throw new ApiError(400, 'Nenhum modelo selecionado. Abra as Configurações e escolha um modelo.');
  }

  const adapters: Record<Protocol, (r: ChatRequest) => Promise<void>> = {
    'chat-completions': chatCompletions,
    responses,
    messages,
    'generate-content': generateContent,
    interactions: generateContent,
  };

  await adapters[req.protocol](req);
}
