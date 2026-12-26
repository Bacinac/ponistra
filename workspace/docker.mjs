// The Docker of a guest on a Ponistra OS machine for the workspace's shell and the scripts it
// starts: `ponistra-docker <machine>/<guest>` asks this service, which holds the workspace's token,
// for a socket of that guest and prints it as DOCKER_HOST for the stock `docker` CLI. Each
// connection to the socket is a WebSocket to Ponistra, which carries it over the machine's link to
// `docker system dial-stdio` in the guest, as the workspace's owner.
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { join } from 'node:path';

export const ROOT = '/tmp/ponistra-docker';
export const CONTROL = 'control.sock';
// Ends what the client sends while the daemon's answer goes on: a pipe into `docker run -i`.
export const EOF = '{"type":"eof"}';
const NAMED = /^([A-Za-z0-9][A-Za-z0-9.-]{0,62})\/([A-Za-z0-9][A-Za-z0-9-]{0,62})$/;
// A connection's sends waiting to be written before it stops reading the client, and again below.
const HELD = 16;
const PING = 30_000;

const SENTENCES = {
  refused: "Ponistra refused the workspace's token",
  workspace_owner_missing: "the workspace's owner has no account in Ponistra",
  invalid_guest: 'name the guest as <machine>/<guest>',
  machine_missing: 'Ponistra has no machine of that name',
  machine_not_managed: "the workspace's owner does not manage this machine",
  machine_ambiguous: 'several machines go by that name; name it by its id',
  not_found: "the machine is gone, or the workspace's owner no longer manages it",
  guest_missing: 'the machine has no such guest',
  docker_guest_owned: 'the guest opens only for its owner, another account',
  docker_guest_not_running: 'the guest is not running',
  docker_missing: 'the guest has no Docker',
  docker_down: "the guest's Docker daemon does not answer",
  docker_denied: "the guest's Docker refused the connection",
  docker_command_refused: "the machine's Ponistra OS cannot carry a guest's Docker; update it",
  docker_agent_without_eof:
    "the machine's Ponistra OS cannot end a pipe into Docker (agent 0.2.215 or later); update it",
  guest_unavailable: "the machine's guests are unavailable: Incus is not running",
  guest_offline: 'the machine is not connected to Ponistra',
  computer_offline: 'the machine is not connected to Ponistra',
  computer_timeout: 'the machine did not answer',
  location_unreachable: "the machine's link fell",
  location_closed: "the guest's Docker ended the connection",
  location_failed: "the guest's Docker failed",
  location_garbled: "the guest's Docker stream was garbled",
};

/** What an error Ponistra names means, for the person reading the shell. */
export const sentenceOf = (error) => SENTENCES[error] ?? error;

/** An Engine API answer that the `docker` CLI prints as the daemon's error, for a connection
    the guest never answered. */
export const refusal = (first, sentence) => {
  const body = JSON.stringify({ message: `ponistra: ${sentence}` });
  const head =
    'HTTP/1.1 502 Bad Gateway\r\nContent-Type: application/json\r\n' +
    `Content-Length: ${Buffer.byteLength(body)}\r\nConnection: close\r\n\r\n`;
  return first.startsWith('HEAD ') ? head : head + body;
};

/** Carries one connection of the `docker` CLI over the WebSocket `open()` gives: bytes both ways,
    the client's half-close as EOF, Ponistra's refusal as the daemon's error while nothing has been
    answered yet, and a connection cut off once something was, so the CLI fails rather than ends. */
export const bridge = (client, open) => {
  let first = '';
  let opened = false;
  let ending = false;
  let answered = false;
  let done = false;
  let held = 0;
  const pending = [];
  const socket = open();
  const beat = setInterval(() => opened && socket.ping(), PING);

  const sent = () => {
    held -= 1;
    if (held <= HELD / 2) client.resume();
  };
  const forward = (data) => {
    held += 1;
    if (held >= HELD) client.pause();
    socket.send(data, { binary: true }, sent);
  };
  const finish = (sentence) => {
    if (done) return;
    done = true;
    clearInterval(beat);
    if (sentence === null) client.end();
    else if (answered) client.destroy();
    else client.end(refusal(first, sentence));
  };

  client.on('data', (data) => {
    if (first.length < 8) first += data.subarray(0, 8 - first.length).toString('latin1');
    if (opened) forward(data);
    else pending.push(data);
  });
  client.on('end', () => {
    ending = true;
    if (opened && !done) socket.send(EOF);
  });
  client.on('close', () => {
    clearInterval(beat);
    done = true;
    if (opened) socket.close(1000);
    else socket.terminate();
  });
  client.on('error', () => client.destroy());

  socket.on('open', () => {
    opened = true;
    for (const data of pending.splice(0)) forward(data);
    if (ending) socket.send(EOF);
  });
  socket.on('message', (data) => {
    answered = true;
    if (!client.write(data)) {
      socket.pause();
      client.once('drain', () => socket.resume());
    }
  });
  socket.on('close', (code, reason) => {
    const said = reason.toString();
    if (code === 1000) finish(null);
    else finish(said ? sentenceOf(said) : `the connection to Ponistra ended (${code})`);
  });
  socket.on('error', (error) => {
    const status = /Unexpected server response: (\d+)/.exec(error.message)?.[1];
    finish(
      status === '403' ? sentenceOf('refused') : `Ponistra cannot be reached: ${error.message}`,
    );
  });
};

/** Ponistra's answer to the guest the shell named: {computer, machine, guest} or {error}. */
const askPonistra = (publicUrl, token) => async (name) => {
  try {
    const answer = await fetch(new URL('/api/workspace/docker', publicUrl), {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ guest: name }),
      signal: AbortSignal.timeout(60_000),
    });
    const said = await answer.json().catch(() => ({ error: `Ponistra answered ${answer.status}` }));
    return answer.ok ? said : { error: sentenceOf(said.error ?? `${answer.status}`) };
  } catch (error) {
    return { error: `Ponistra cannot be reached: ${error.message}` };
  }
};

/** Serves the control socket under `root` and a socket per guest named through it. */
export const serveGuests = async ({ publicUrl, token, root = ROOT, ask, open }) => {
  if (!open) {
    const { WebSocket } = await import('ws');
    const base = new URL(publicUrl);
    base.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
    open = (computer, guest) =>
      new WebSocket(new URL(`/api/workspace/docker/${computer}/${guest}`, base), {
        headers: { authorization: `Bearer ${token}` },
      });
  }
  ask ??= askPonistra(publicUrl, token);
  const served = new Map();

  const serve = async ({ computer, machine, guest }) => {
    const path = join(root, machine, `${guest}.sock`);
    const held = served.get(path);
    if (held?.computer === computer) return path;
    held?.server.close();
    mkdirSync(join(root, machine), { recursive: true, mode: 0o700 });
    rmSync(path, { force: true });
    const server = createServer({ allowHalfOpen: true }, (client) =>
      bridge(client, () => open(computer, guest)),
    );
    await new Promise((resolve, reject) => server.once('error', reject).listen(path, resolve));
    server.on('error', (error) => console.error(`the Docker socket of ${machine}/${guest}`, error));
    served.set(path, { computer, server });
    return path;
  };

  mkdirSync(root, { recursive: true, mode: 0o700 });
  const control = join(root, CONTROL);
  rmSync(control, { force: true });
  const server = createServer((asking) => {
    let given = '';
    asking.setEncoding('utf8');
    asking.on('error', () => asking.destroy());
    asking.on('data', async (chunk) => {
      given += chunk;
      if (!given.includes('\n')) return;
      asking.removeAllListeners('data');
      const name = given.slice(0, given.indexOf('\n'));
      let answer;
      if (!NAMED.test(name)) answer = { error: sentenceOf('invalid_guest') };
      else {
        const found = await ask(name);
        try {
          answer = found.error ? found : { host: `unix://${await serve(found)}` };
        } catch (error) {
          console.error(`the Docker socket of ${name} did not open`, error);
          answer = { error: `the workspace could not open its socket: ${error.message}` };
        }
      }
      asking.end(`${JSON.stringify(answer)}\n`);
    });
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(control, resolve));
  return {
    control,
    served,
    close: () =>
      [server, ...[...served.values()].map((each) => each.server)].forEach((each) => each.close()),
  };
};

/** What the workspace's service answers to the guest named, through its control socket. */
export const asked = (name, root = ROOT) =>
  new Promise((resolve) => {
    let said = '';
    const asking = createConnection(join(root, CONTROL), () => asking.write(`${name}\n`));
    asking.setEncoding('utf8');
    asking.on('data', (chunk) => (said += chunk));
    asking.on('end', () => {
      try {
        resolve(JSON.parse(said));
      } catch {
        resolve({ error: "the workspace's service gave no answer" });
      }
    });
    asking.on('error', (error) =>
      resolve({
        error:
          error.code === 'ENOENT' || error.code === 'ECONNREFUSED'
            ? "the workspace's service does not serve guests' Docker; restart the workspace"
            : error.message,
      }),
    );
  });

if (import.meta.url === `file://${process.argv[1]}`) {
  const [name, ...args] = process.argv.slice(2);
  if (!name || !NAMED.test(name)) {
    process.stderr.write(
      'usage: ponistra-docker <machine>/<guest> [docker arguments…]\n' +
        "  prints the guest's DOCKER_HOST, or runs `docker` there with the arguments given\n",
    );
    process.exit(2);
  }
  const said = await asked(name);
  if (said.error) {
    process.stderr.write(`ponistra-docker: ${name}: ${said.error}\n`);
    process.exit(1);
  }
  if (args.length === 0) {
    process.stdout.write(`${said.host}\n`);
    process.exit(0);
  }
  const ran = spawnSync('docker', args, {
    stdio: 'inherit',
    env: { ...process.env, DOCKER_HOST: said.host },
  });
  process.exit(ran.status ?? 1);
}
