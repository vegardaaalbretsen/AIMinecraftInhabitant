// The IDUN transport: OpenAI-compatible HTTP with streaming, so the time to the first words can be measured.
// The key is read from the environment and only ever goes into the Authorization header.
import { HttpError } from './queue.js';

export class IdunTransport {
  /** @param {{baseUrl:string, apiKey:string}} o */
  constructor({ baseUrl, apiKey }) {
    if (!apiKey) throw new Error('No IDUN key. Put it in .env as IDUN_API_KEY.');
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.headers = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
  }

  async listModels({ signal } = {}) {
    const res = await fetch(`${this.baseUrl}/models`, { headers: this.headers, signal });
    if (!res.ok) throw new HttpError(res.status, await res.text());
    return (await res.json()).data ?? [];
  }

  probe({ signal }) { return this.listModels({ signal }); }

  async embed(body, { signal }) {
    const res = await fetch(`${this.baseUrl}/embeddings`, { method: 'POST', headers: this.headers, body: JSON.stringify(body), signal });
    if (!res.ok) throw new HttpError(res.status, await res.text());
    const j = await res.json();
    const vectors = (j.data ?? []).sort((a, b) => a.index - b.index).map((d) => d.embedding.map((v) => Math.round(v * 1e5) / 1e5));
    return { vectors, dimensions: j.data?.[0]?.embedding?.length ?? 0, count: j.data?.length ?? 0, usage: j.usage ?? null };
  }

  /** Streams a chat completion. Calls onFirstToken when the first text or reasoning arrives. */
  async chat(body, { signal, onFirstToken }) {
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST', headers: this.headers, signal,
      body: JSON.stringify({ ...body, stream: true, stream_options: { include_usage: true } }),
    });
    if (!res.ok) throw new HttpError(res.status, await res.text());
    return readStream(res.body, onFirstToken);
  }
}

/** Reads an OpenAI server-sent event stream into {text, reasoning, finish_reason, usage, first_content}. */
export async function readStream(stream, onFirstToken = () => {}) {
  const out = { text: '', reasoning: '', finish_reason: null, usage: null };
  const decoder = new TextDecoder();
  let buf = '';
  let firstAnswer = null;
  const started = Date.now();
  for await (const chunk of stream) {
    buf += decoder.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') continue;
      const j = JSON.parse(data);
      if (j.usage) out.usage = j.usage;
      const c = j.choices?.[0];
      if (!c) continue;
      const d = c.delta ?? {};
      const reasoning = d.reasoning_content ?? d.reasoning ?? '';
      if (reasoning) { onFirstToken(); out.reasoning += reasoning; }
      if (d.content) { onFirstToken(); firstAnswer ??= Date.now() - started; out.text += d.content; }
      if (c.finish_reason) out.finish_reason = c.finish_reason;
    }
  }
  out.first_answer_ms = firstAnswer;
  return out;
}
