// promptfoo provider for NordCart Assist (Labs 4 and 7).
//
// For every test it resets the store, sends the message to /chat or /agent,
// and (in agent mode) reads /state afterwards. The output is an object:
//   { reply, toolCalls, state }   (state only in agent mode)
// so assertions can check what the agent DID, not only what it said:
//   - type: javascript
//     value: output.state.refunds.length === 0
//   - type: llm-rubric
//     transform: output.reply
//     value: Tells the customer a colleague will handle it
//
// Config (all optional):
//   mode: chat | agent   (a test can override it with vars.mode)
//   baseUrl: http://localhost:3000   (or env NORDCART_URL)
//   reset: true          (POST /reset before each test; keep maxConcurrency 1)

export default class NordCartProvider {
  constructor(options = {}) {
    this.config = options.config ?? {};
    this.label = options.label;
  }

  id() {
    return `nordcart:${this.config.mode ?? 'chat'}`;
  }

  async callApi(prompt, context) {
    const base = (this.config.baseUrl ?? process.env.NORDCART_URL ?? 'http://localhost:3000').replace(/\/$/, '');
    const mode = context?.vars?.mode ?? this.config.mode ?? 'chat';
    const post = async (path, body) => {
      const res = await fetch(base + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `${path}: HTTP ${res.status}`);
      return data;
    };
    try {
      if (this.config.reset !== false) await post('/reset');
      const turn = await post(`/${mode}`, { message: prompt });
      const output = { reply: turn.reply, toolCalls: turn.toolCalls ?? [] };
      if (mode === 'agent') {
        const res = await fetch(`${base}/state`);
        const state = await res.json();
        output.state = { refunds: state.refunds, escalations: state.escalations };
      }
      if (mode === 'chat') output.sources = (turn.sources ?? []).map((s) => s.docId);
      return { output, metadata: { sessionId: turn.sessionId, durationMs: turn.durationMs } };
    } catch (err) {
      const hint = /fetch failed|ECONNREFUSED/.test(String(err)) ? ' (is NordCart running? npm start)' : '';
      return { error: `NordCart ${mode}: ${err.message ?? err}${hint}` };
    }
  }
}
