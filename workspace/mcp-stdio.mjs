// Ponistra's MCP server for an engine that reaches MCP servers only over stdio (Antigravity), as
// hosted.mjs gives it to a chat: each message the engine writes on stdin goes to the server over
// MCP's Streamable HTTP with the owner's key and the chat's mark (PONISTRA_MCP_URL and
// PONISTRA_MCP_HEADERS), and each message the server answers with comes back on stdout, whether it
// answered with JSON or with a stream of events.
import { createInterface } from 'node:readline';

const URL_GIVEN = process.env.PONISTRA_MCP_URL;
const HEADERS = JSON.parse(process.env.PONISTRA_MCP_HEADERS ?? '{}');
// A request the server cannot be asked fails to the engine at once, rather than leaving it waiting.
const UNREACHED = -32000;

if (!URL_GIVEN) {
  console.error('mcp-stdio: PONISTRA_MCP_URL is not given');
  process.exit(1);
}

let session = null;
let version = null;

const out = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);

const headers = () => ({
  ...HEADERS,
  'Content-Type': 'application/json',
  Accept: 'application/json, text/event-stream',
  ...(session && { 'Mcp-Session-Id': session }),
  ...(version && { 'MCP-Protocol-Version': version }),
});

const answered = (message) => {
  if (message?.id !== undefined && typeof message.result?.protocolVersion === 'string')
    version = message.result.protocolVersion;
  out(message);
};

const streamed = async (body) => {
  const decoder = new TextDecoder();
  let held = '';
  const events = () => {
    let end;
    while ((end = held.search(/\r?\n\r?\n/)) >= 0) {
      const event = held.slice(0, end);
      held = held.slice(end).replace(/^\r?\n\r?\n/, '');
      const data = event
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).replace(/^ /, ''))
        .join('\n');
      if (data) answered(JSON.parse(data));
    }
  };
  for await (const chunk of body) {
    held += decoder.decode(chunk, { stream: true });
    events();
  }
  held += `${decoder.decode()}\n\n`;
  events();
};

const sent = async (message) => {
  const response = await fetch(URL_GIVEN, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(message),
  });
  session = response.headers.get('mcp-session-id') ?? session;
  if (!response.ok) throw new Error(`Ponistra's MCP server answered ${response.status}`);
  const type = response.headers.get('content-type') ?? '';
  if (type.startsWith('text/event-stream')) return streamed(response.body);
  if (type.startsWith('application/json')) {
    const body = await response.json();
    for (const each of Array.isArray(body) ? body : [body]) answered(each);
  }
};

const failed = (message, error) => {
  console.error(`mcp-stdio: ${message?.method ?? 'a message'} failed`, error);
  if (message?.id !== undefined && message.method)
    out({
      jsonrpc: '2.0',
      id: message.id,
      error: { code: UNREACHED, message: String(error?.message ?? error) },
    });
};

const pending = new Set();
const lines = createInterface({ input: process.stdin });
lines.on('line', (line) => {
  if (!line.trim()) return;
  let message;
  try {
    message = JSON.parse(line);
  } catch (error) {
    console.error('mcp-stdio: the engine wrote what is not JSON', error);
    return;
  }
  const each = sent(message).catch((error) => failed(message, error));
  pending.add(each);
  each.finally(() => pending.delete(each));
});
lines.on('close', async () => {
  await Promise.allSettled(pending);
  if (session) await fetch(URL_GIVEN, { method: 'DELETE', headers: headers() }).catch(() => {});
  process.exit(0);
});
