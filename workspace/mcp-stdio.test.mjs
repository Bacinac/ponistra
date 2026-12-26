// Ponistra's MCP server for each engine as hosted.mjs gives it: over HTTP where the engine takes
// it, else over stdio through mcp-stdio.mjs, which carries the engine's messages to a stand-in for
// Ponistra's Streamable HTTP server and its answers back, in JSON or as events. Run: node --test workspace/
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { after, before, test } from 'node:test';

const HOME = mkdtempSync(join(tmpdir(), 'ponistra-mcp-stdio-'));
process.env.HOME = HOME;
const MARK = 'm'.repeat(43);
const SESSION = 'mcp-session-1';

const heard = [];
let server;
let url;

before(async () => {
  server = createServer((request, response) => {
    let body = '';
    request.on('data', (part) => (body += part));
    request.on('end', () => {
      const message = body ? JSON.parse(body) : null;
      heard.push({ method: request.method, headers: request.headers, message });
      if (request.method === 'DELETE') return response.writeHead(200).end();
      if (message.method === 'initialize') {
        response.writeHead(200, { 'Content-Type': 'application/json', 'Mcp-Session-Id': SESSION });
        return response.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id: message.id,
            result: { protocolVersion: '2025-06-18', capabilities: {} },
          }),
        );
      }
      if (message.id === undefined) return response.writeHead(202).end();
      if (message.params?.name === 'broken') return response.writeHead(500).end();
      response.writeHead(200, { 'Content-Type': 'text/event-stream' });
      response.write(
        `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/progress', params: { progress: 1 } })}\n\n`,
      );
      response.end(
        `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: message.id, result: { content: [{ type: 'text', text: 'reported' }] } })}\n\n`,
      );
    });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  url = `http://127.0.0.1:${server.address().port}/api/mcp`;
  writeFileSync(
    join(HOME, '.claude.json'),
    JSON.stringify({
      mcpServers: { ponistra: { type: 'http', url, headers: { Authorization: 'Bearer owner' } } },
    }),
  );
});

after(() => server.close());

const engine = (http) => ({ mcpServes: (transport) => http && transport === 'http' });

test('an engine that takes MCP over HTTP reaches Ponistra so, and one that does not through the bridge', async () => {
  const { serversFor, MARK_HEADER } = await import('./hosted.mjs');
  assert.deepEqual(serversFor(engine(true), MARK), [
    {
      type: 'http',
      name: 'ponistra',
      url,
      headers: [
        { name: 'Authorization', value: 'Bearer owner' },
        { name: MARK_HEADER, value: MARK },
      ],
    },
  ]);
  const [bridge] = serversFor(engine(false), MARK);
  assert.equal(bridge.type, undefined);
  assert.equal(bridge.command, process.execPath);
  assert.match(bridge.args[0], /mcp-stdio\.mjs$/);
  assert.deepEqual(Object.fromEntries(bridge.env.map(({ name, value }) => [name, value])), {
    PONISTRA_MCP_URL: url,
    PONISTRA_MCP_HEADERS: JSON.stringify({ Authorization: 'Bearer owner', [MARK_HEADER]: MARK }),
  });
});

test('the bridge carries messages both ways, keeps the session and fails a request the server refuses', async () => {
  const { serversFor } = await import('./hosted.mjs');
  const [bridge] = serversFor(engine(false), MARK);
  const env = {
    ...process.env,
    ...Object.fromEntries(bridge.env.map(({ name, value }) => [name, value])),
  };
  const child = spawn(bridge.command, bridge.args, { env, stdio: ['pipe', 'pipe', 'ignore'] });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const read = async () => JSON.parse((await lines.next()).value);
  const write = (message) =>
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);

  write({
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'agy', version: '1' },
    },
  });
  assert.equal((await read()).result.protocolVersion, '2025-06-18');
  write({ method: 'notifications/initialized' });
  write({
    id: 2,
    method: 'tools/call',
    params: { name: 'report_to_round', arguments: { state: 'done', text: 'green' } },
  });
  assert.equal((await read()).method, 'notifications/progress');
  assert.deepEqual(await read(), {
    jsonrpc: '2.0',
    id: 2,
    result: { content: [{ type: 'text', text: 'reported' }] },
  });
  write({ id: 3, method: 'tools/call', params: { name: 'broken', arguments: {} } });
  const refused = await read();
  assert.equal(refused.id, 3);
  assert.equal(refused.error.code, -32000);

  const [first, ...rest] = heard.filter((each) => each.method === 'POST');
  assert.equal(first.headers.authorization, 'Bearer owner');
  assert.equal(first.headers['x-ponistra-chat'], MARK);
  assert.equal(first.headers['mcp-session-id'], undefined);
  for (const each of rest) {
    assert.equal(each.headers['mcp-session-id'], SESSION);
    assert.equal(each.headers['mcp-protocol-version'], '2025-06-18');
    assert.equal(each.headers['x-ponistra-chat'], MARK);
  }
  child.stdin.end();
  await new Promise((done) => child.on('exit', done));
  assert.equal(heard.at(-1).method, 'DELETE');
});
