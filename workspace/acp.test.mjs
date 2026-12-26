// The contract's own transport and client: JSON-RPC both ways, refusals by name, a request withdrawn
// from either side, and an engine that ignores what Ponistra asks of it in `_meta`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CODES, contentOf, Engine, METHODS, paired, reasonOf, refused, RpcError } from './acp.mjs';

test('requests are answered, refusals arrive by name and unknown methods are refused', async () => {
  const [client, agent] = paired();
  agent
    .handle('add', ({ a, b }) => a + b)
    .handle('refuse', () => {
      throw refused('not_ended');
    });
  assert.equal(await client.request('add', { a: 2, b: 3 }), 5);
  const refusal = await client.request('refuse', {}).catch((error) => error);
  assert.equal(reasonOf(refusal), 'not_ended');
  const unknown = await client.request('nothing', {}).catch((error) => error);
  assert.ok(unknown instanceof RpcError);
  assert.equal(unknown.code, CODES.methodNotFound);
});

test('a request withdrawn by its sender aborts the handler and is answered as cancelled', async () => {
  const [client, agent] = paired();
  let aborted = false;
  agent.handle(
    'wait',
    (_, signal) =>
      new Promise((resolve) => signal.addEventListener('abort', () => resolve((aborted = true)))),
  );
  const withdrawn = new AbortController();
  const asked = client.request('wait', {}, withdrawn.signal);
  await new Promise((resolve) => setImmediate(resolve));
  withdrawn.abort();
  const error = await asked.catch((each) => each);
  assert.equal(error.code, CODES.cancelled);
  assert.equal(aborted, true);
});

test('a connection that ends fails what waits on it', async () => {
  const [client, agent] = paired();
  agent.handle('wait', () => new Promise(() => {}));
  const asked = client.request('wait', {});
  client.ended();
  assert.equal((await asked.catch((error) => error)).message, 'closed');
  assert.equal((await client.request('wait', {}).catch((error) => error)).message, 'closed');
});

test('an engine that keeps no model asked at start is given it as ACP sets one', async () => {
  const [client, agent] = paired();
  const set = [];
  const model = (currentValue) => [
    { id: 'm', name: 'Model', category: 'model', type: 'select', currentValue, options: [] },
  ];
  agent
    .handle(METHODS.initialize, () => ({
      protocolVersion: 1,
      agentCapabilities: { sessionCapabilities: {} },
    }))
    .handle(METHODS.newSession, () => ({ sessionId: 'theirs', configOptions: model('default') }))
    .handle(
      METHODS.setConfigOption,
      (params) => set.push(params) && { configOptions: model(params.value) },
    );
  const engine = await new Engine(client, {
    permission: () => {},
    elicitation: () => {},
  }).initialize();
  const answer = await engine.newSession('/work', { sessionId: 'ours', model: 'fast' });
  assert.equal(answer.sessionId, 'theirs');
  assert.deepEqual(set, [{ sessionId: 'theirs', configId: 'm', value: 'fast' }]);
  assert.equal(engine.serves('queue'), false);
  assert.equal(await engine.withdraw('theirs', 'x'), false);
  await assert.rejects(
    engine.resumeSession('theirs', '/work'),
    (error) => reasonOf(error) === 'no_resume',
  );
  await assert.rejects(engine.close('theirs'), (error) => reasonOf(error) === 'no_close');
});

test('an engine of another protocol is refused', async () => {
  const [client, agent] = paired();
  agent.handle(METHODS.initialize, () => ({ protocolVersion: 2 }));
  await assert.rejects(
    new Engine(client, { permission: () => {}, elicitation: () => {} }).initialize(),
    /protocol 2/,
  );
});

test('Ponistra’s content becomes ACP’s blocks', () => {
  assert.deepEqual(contentOf('hi', [{ media_type: 'image/png', data: 'aGk=' }]), [
    { type: 'text', text: 'hi' },
    { type: 'image', mimeType: 'image/png', data: 'aGk=' },
  ]);
  assert.deepEqual(contentOf(null, []), []);
});
