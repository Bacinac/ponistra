// The guests' Docker sockets of the workspace (docker.mjs): a connection of the `docker` CLI over a
// stand-in for Ponistra's WebSocket, and the control socket `ponistra-docker` asks.
// Run: node --test workspace/
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { asked, bridge, EOF, refusal, serveGuests } from './docker.mjs';

const root = mkdtempSync(join(tmpdir(), 'docker-'));
after(() => rmSync(root, { recursive: true, force: true }));

/** Ponistra's end of a connection, as `ws` gives it. */
class Ponistra extends EventEmitter {
  constructor() {
    super();
    this.sent = [];
    this.closed = null;
  }
  send(data, options, done) {
    this.sent.push(typeof data === 'string' ? data : Buffer.from(data).toString());
    done?.();
  }
  ping() {}
  pause() {}
  resume() {}
  close(code) {
    this.closed = code;
  }
  terminate() {
    this.closed = 'terminated';
  }
}

let count = 0;
/** A client's connection bridged to a stand-in; what the client reads once the bridge ends it. */
const connected = async (said) => {
  const path = join(root, `${(count += 1)}.sock`);
  const ponistra = new Ponistra();
  const server = createServer({ allowHalfOpen: true }, (client) =>
    bridge(client, () => {
      setImmediate(() => ponistra.emit('open'));
      return ponistra;
    }),
  );
  await new Promise((resolve) => server.listen(path, resolve));
  const client = createConnection(path);
  const read = new Promise((resolve) => {
    let got = '';
    client.on('data', (chunk) => (got += chunk));
    client.on('close', () => resolve(got));
  });
  await said(client, ponistra);
  const got = await read;
  server.close();
  return { got, ponistra };
};

const until = async (check) => {
  for (let tried = 0; !check(); tried += 1) {
    if (tried > 200) throw new Error('never');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};

test('bytes go both ways and the end of what the client sends goes on as EOF', async () => {
  const { got, ponistra } = await connected(async (client, ponistra) => {
    client.end('POST /containers/x/attach');
    await until(() => ponistra.sent.length === 2);
    ponistra.emit('message', Buffer.from('HTTP/1.1 101 UPGRADED\r\n\r\nx'));
    ponistra.emit('close', 1000, Buffer.from(''));
  });
  assert.deepEqual(ponistra.sent, ['POST /containers/x/attach', EOF]);
  assert.equal(got, 'HTTP/1.1 101 UPGRADED\r\n\r\nx');
});

test("Ponistra's refusal before any answer reads as the daemon's error", async () => {
  const { got } = await connected(async (client, ponistra) => {
    client.write('GET /_ping HTTP/1.1\r\n\r\n');
    await until(() => ponistra.sent.length === 1);
    ponistra.emit('close', 4000, Buffer.from('docker_guest_not_running'));
  });
  assert.match(got, /^HTTP\/1\.1 502 Bad Gateway\r\n/);
  assert.ok(got.endsWith('{"message":"ponistra: the guest is not running"}'));
});

test('a link that falls once something was answered cuts the connection off', async () => {
  const { got } = await connected(async (client, ponistra) => {
    client.write('GET /containers/x/logs?follow=1 HTTP/1.1\r\n\r\n');
    await until(() => ponistra.sent.length === 1);
    ponistra.emit('message', Buffer.from('HTTP/1.1 200 OK\r\n\r\ntick'));
    ponistra.emit('close', 4000, Buffer.from('location_unreachable'));
  });
  assert.equal(got, 'HTTP/1.1 200 OK\r\n\r\ntick');
});

test('a token Ponistra refuses is named, as is a Ponistra it cannot reach', async () => {
  const refused = await connected(async (client, ponistra) => {
    client.write('GET /_ping HTTP/1.1\r\n\r\n');
    await until(() => ponistra.sent.length === 1);
    ponistra.emit('error', new Error('Unexpected server response: 403'));
  });
  assert.match(refused.got, /ponistra: Ponistra refused the workspace's token/);
  const away = await connected(async (client, ponistra) => {
    client.write('GET /_ping HTTP/1.1\r\n\r\n');
    await until(() => ponistra.sent.length === 1);
    ponistra.emit('error', new Error('connect ECONNREFUSED'));
  });
  assert.match(away.got, /Ponistra cannot be reached: connect ECONNREFUSED/);
});

test('a HEAD is refused without a body', () => {
  assert.ok(refusal('HEAD /_', 'no').endsWith('\r\n\r\n'));
  assert.ok(refusal('GET /_p', 'no').endsWith('{"message":"ponistra: no"}'));
});

test('the control socket opens a socket per guest Ponistra names, and says why it does not', async () => {
  const opened = [];
  const served = await serveGuests({
    publicUrl: 'http://ponistra',
    token: 't',
    root,
    ask: async (name) =>
      name === 'office/web'
        ? { computer: 'c1', machine: 'office', guest: 'web' }
        : { error: 'Ponistra has no machine of that name' },
    open: (computer, guest) => {
      const ponistra = new Ponistra();
      opened.push([computer, guest, ponistra]);
      setImmediate(() => ponistra.emit('open'));
      return ponistra;
    },
  });
  try {
    const path = join(root, 'office', 'web.sock');
    assert.deepEqual(await asked('office/web', root), { host: `unix://${path}` });
    assert.deepEqual(await asked('office/web', root), { host: `unix://${path}` });
    assert.deepEqual(await asked('nowhere/web', root), {
      error: 'Ponistra has no machine of that name',
    });
    assert.deepEqual(await asked('office', root), { error: 'name the guest as <machine>/<guest>' });
    const client = createConnection(path);
    await until(() => opened.length === 1);
    client.destroy();
    const [[computer, guest, ponistra]] = opened;
    assert.deepEqual([computer, guest], ['c1', 'web']);
    await until(() => ponistra.sent.at(-1) === EOF);
    ponistra.emit('close', 1000, Buffer.from(''));
  } finally {
    served.close();
  }
  assert.match((await asked('office/web', root)).error, /does not serve guests' Docker/);
});
