// The engines' skills in the owner's home as Ponistra lists, writes and removes them (SA6), over a
// home of its own. Run: node --test workspace/
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const HOME = mkdtempSync(join(tmpdir(), 'ponistra-memory-'));
process.env.HOME = HOME;
process.env.PONISTRA_PUBLIC_URL ??= 'http://ponistra.invalid';
const { memoryAnswered } = await import('./memory.mjs');

const PUBLISHED = '---\nname: plan\n---\n\n<!-- Published from the memory in Ponistra; -->\n';
const hashOf = (text) => createHash('sha256').update(text).digest('hex');
const asked = (method, path, body = {}, search = '') =>
  memoryAnswered({ method }, path, new URL(`http://workspace${path}${search}`), async () => body);
const written = (file, text, hash = '') =>
  asked('POST', '/ponistra/memory/write', { store: 'home', file, hash, text });

test('a skill is written into a folder not there yet, and its file is read back', async () => {
  await written('.agents/skills/plan/SKILL.md', PUBLISHED);
  await written('.agents/skills/plan/scripts/page.html', '<p></p>\n');
  const folder = join(HOME, '.agents/skills/plan');
  assert.ok(statSync(folder).isDirectory());
  assert.equal(readFileSync(join(folder, 'SKILL.md'), 'utf8'), PUBLISHED);
  const read = await asked(
    'GET',
    '/ponistra/memory/file',
    {},
    '?store=home&file=.agents/skills/plan/scripts/page.html',
  );
  assert.deepEqual(read, { text: '<p></p>\n', hash: hashOf('<p></p>\n') });
});

test('the engines roots are listed with their words, and the owners skills with their files, those not of text by name', async () => {
  const own = join(HOME, '.claude/skills/moja');
  mkdirSync(join(own, '.git'), { recursive: true });
  writeFileSync(join(own, 'SKILL.md'), '---\nname: moja\n---\nMoja.\n');
  writeFileSync(join(own, 'logo.png'), Buffer.from([0x89, 0x50, 0xff, 0xfe]));
  writeFileSync(join(own, '.git', 'HEAD'), 'ref\n');
  const { roots, skills } = await asked('GET', '/ponistra/memory/skills');
  assert.deepEqual(roots, [
    { root: '.claude/skills', words: 'claude' },
    { root: '.agents/skills', words: 'codex' },
    { root: '.gemini/config/skills', words: 'codex' },
  ]);
  assert.deepEqual(
    skills.map(({ root, name, ours, files, binary }) => ({
      root,
      name,
      ours,
      files: Object.keys(files),
      binary,
    })),
    [
      {
        root: '.claude/skills',
        name: 'moja',
        ours: false,
        files: ['SKILL.md'],
        binary: ['logo.png'],
      },
      {
        root: '.agents/skills',
        name: 'plan',
        ours: true,
        files: ['SKILL.md', 'scripts/page.html'],
        binary: [],
      },
    ],
  );
});

test('only a folder Ponistra wrote loses its files, and no link leads a write out of its folder', async () => {
  await assert.rejects(
    asked('POST', '/ponistra/memory/skills/remove', { paths: ['.claude/skills/moja'] }),
    {
      status: 409,
      message: 'not_ours',
    },
  );
  await asked('POST', '/ponistra/memory/skills/remove', { paths: ['.agents/skills/plan/scripts'] });
  assert.ok(!existsSync(join(HOME, '.agents/skills/plan/scripts')));
  await asked('POST', '/ponistra/memory/skills/remove', { paths: ['.agents/skills/plan'] });
  assert.ok(!existsSync(join(HOME, '.agents/skills/plan')));
  symlinkSync(tmpdir(), join(HOME, '.claude/skills/out'));
  await assert.rejects(written('.claude/skills/out/SKILL.md', PUBLISHED), {
    status: 400,
    message: 'invalid_file',
  });
  await assert.rejects(written('.claude/skills/../x/SKILL.md', PUBLISHED), {
    status: 400,
    message: 'invalid_file',
  });
});
