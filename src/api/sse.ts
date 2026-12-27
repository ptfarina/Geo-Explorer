// Leitor SSE compatível com stream: true de Chat Completions, Responses e Anthropic Messages.
export async function* readSseData(response: Response): AsyncGenerator<string> {
  if (!response.body) {
    const text = await response.text();
    if (text.trim()) yield text;
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let dataLines: string[] = [];

  const flush = (): string | null => {
    if (dataLines.length === 0) return null;
    const payload = dataLines.join('\n');
    dataLines = [];
    return payload;
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

      let newlineIndex = buffer.indexOf('\n');
      while (newlineIndex !== -1) {
        const line = buffer.slice(0, newlineIndex);
        buffer = buffer.slice(newlineIndex + 1);

        if (line === '') {
          const payload = flush();
          if (payload !== null) yield payload;
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trimStart());
        }
        // event:, id:, retry: e comentários (":") são ignorados
        newlineIndex = buffer.indexOf('\n');
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      if (buffer.startsWith('data:')) dataLines.push(buffer.slice(5).trimStart());
    }
    const tail = flush();
    if (tail !== null) yield tail;
  } finally {
    reader.releaseLock();
  }
}
