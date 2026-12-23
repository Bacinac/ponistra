import { expect, test } from 'vitest';

// Every screen takes every control from the shared kit (controls.tsx, dialogs.tsx, headed.tsx,
// choice.tsx), every colour from theme.css's tokens and every word from i18n, so that the same
// thing looks and works the same on every screen.
const SCRIPTS = import.meta.glob<string>(
  ['./**/*.{ts,tsx}', '!./**/*.test.{ts,tsx}', '!./i18n/**'],
  { query: '?raw', import: 'default', eager: true },
);
// Vitest hands a stylesheet over empty, so it is read from the disk; the app's types know no Node,
// hence the module named at run time and its one function typed here.
const { readFileSync } = (await import(/* @vite-ignore */ `node:${'fs'}`)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const SOURCES: Record<string, string> = {
  ...SCRIPTS,
  ...Object.fromEntries(
    Object.keys(import.meta.glob(['./**/*.css', '!./theme.css'])).map((name) => [
      name,
      readFileSync(new URL(name, import.meta.url), 'utf8'),
    ]),
  ),
};

// The kit itself, and the one hidden file field every picker opens.
const KIT = new Set(['./controls.tsx', './upload.tsx']);

interface Rule {
  why: string;
  pattern: RegExp;
  kit?: boolean;
}

const RULES: Rule[] = [
  {
    why: 'a raw control: take Button, IconButton, LinkButton, Input, Select, TextArea, Check, Radio, Slider, Segmented or Tabs from controls.tsx, Modal or ConfirmDialog from dialogs.tsx, useFilePicker from upload.tsx',
    pattern: /<(button|input|select|textarea|dialog)[\s>/]/g,
    kit: true,
  },
  {
    why: 'a sideways scroll of its own: take Wide, Tabs or TabLinks from controls.tsx, whose scroll also clips what stands absolutely inside it',
    pattern: /\boverflow-x-auto\b/g,
    kit: true,
  },
  {
    why: "the browser's own dialog: take ConfirmDialog or Modal from dialogs.tsx",
    pattern: /\b(window\.)?(confirm|alert|prompt)\(/g,
  },
  {
    why: 'a colour of its own: take a token from theme.css (text-danger, bg-panel, var(--line)…)',
    pattern:
      /#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?|oklch)\(|\b(bg|text|border|fill|stroke|ring|outline|accent|from|to|via|decoration)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)\b/g,
  },
  {
    why: "words written into the markup: put them into i18n's hr.ts and en.ts and show them with t()",
    pattern: /[>}][^<>{}=;]*[A-Za-zČĆŽŠĐčćžšđ]{2}[^<>{}=;]*<\//g,
  },
  {
    why: "words written into an attribute: put them into i18n's hr.ts and en.ts and show them with t()",
    pattern:
      /\b(aria-label|title|placeholder|alt|label|heading)="[^"]*[A-Za-zČĆŽŠĐčćžšđ]{2}[^"]*"/g,
  },
];

// What a rule's pattern matches that is not what it is after.
const ALLOWED = [
  // An address field shows the scheme it waits for (https://, ipp://).
  /^placeholder="[a-z]+:\/\/"$/,
  // A component given the key of its words in i18n, which it shows with t().
  /^[\w-]+="[a-z][A-Za-z]*(\.[\w-]+)+"$/,
  // A unit's symbol after its number, the same in every language.
  /^\}\s*\(?(GB|MB\/s|Mb\/s)\)?\s*<\/$/,
];

// What still stands where the shared kit, tokens and i18n came later, by file. A number may only
// fall: a file that shows fewer findings is lowered here in the same change, and one that reaches
// none leaves the list.
const REMAINING: Record<string, number> = {
  './Brand.tsx': 2,
  './DocumentPage.tsx': 1,
  './MailEditor.tsx': 3,
  './MeetingPage.tsx': 1,
  './SearchPage.tsx': 1,
  './TodayPage.tsx': 21,
  './TrashPage.tsx': 1,
  './WorkspacePage.tsx': 14,
  './about.tsx': 1,
  './ai.tsx': 1,
  './alarms.tsx': 1,
  './board.tsx': 1,
  './calendar.tsx': 12,
  './call.tsx': 2,
  './chat.tsx': 1,
  './chatFiles.tsx': 3,
  './collections.tsx': 1,
  './comments.tsx': 1,
  './compose.tsx': 1,
  './computers/alarms.tsx': 2,
  './computers/sites.tsx': 2,
  './containers/container.tsx': 1,
  './dialogs.tsx': 3,
  './editor/Rulers.tsx': 2,
  './editor/RunBar.tsx': 3,
  './editor/Show.tsx': 1,
  './editor/StylesDialog.tsx': 1,
  './editor/Toolbar.tsx': 2,
  './editor/design.ts': 3,
  './editor/tables.ts': 1,
  './emojiPicker.tsx': 1,
  './favourites.tsx': 1,
  './files.tsx': 2,
  './filesPage.tsx': 2,
  './filesParts.tsx': 5,
  './frame.tsx': 4,
  './guest.tsx': 1,
  './headed.tsx': 1,
  './health.tsx': 2,
  './image/ImageView.tsx': 1,
  './index.css': 13,
  './jobs.tsx': 1,
  './journal.tsx': 1,
  './kinds.tsx': 2,
  './launch.tsx': 1,
  './mail.tsx': 4,
  './mailLater.tsx': 1,
  './mailSealed.tsx': 2,
  './memoryRecords.tsx': 1,
  './outside.tsx': 1,
  './pdf/Device.tsx': 2,
  './pen.tsx': 2,
  './ponistraFiles.tsx': 1,
  './push.ts': 2,
  './reactions.tsx': 1,
  './recipients.tsx': 1,
  './retention.tsx': 3,
  './scan.tsx': 3,
  './screenSharing.tsx': 1,
  './search.tsx': 5,
  './tasks.tsx': 1,
  './transfers.tsx': 1,
  './translation.tsx': 2,
  './tree.tsx': 2,
  './vault/detail.tsx': 2,
  './vault/itemDialog.tsx': 1,
  './vault/page.tsx': 3,
  './voice.tsx': 1,
  './watches/form.tsx': 1,
  './watches/servers.tsx': 1,
  './workspaceHours.tsx': 2,
  './workspaceLimits.tsx': 3,
  './workspaceSpend.tsx': 6,
};

function findings(name: string, text: string) {
  const found: string[] = [];
  const code = name.endsWith('.css') ? text : text.replace(/^\s*(\/\/|\/?\*).*$/gm, '');
  for (const { why, pattern, kit } of RULES) {
    if (kit && KIT.has(name)) continue;
    for (const match of code.matchAll(pattern)) {
      if (ALLOWED.some((allowed) => allowed.test(match[0]))) continue;
      const line = code.slice(0, match.index).split('\n').length;
      found.push(`${name}:${line} ${match[0].trim().slice(0, 60)} — ${why}`);
    }
  }
  return found;
}

test('the sources are read', () => {
  expect(Object.keys(SOURCES).length).toBeGreaterThan(400);
  expect(Object.keys(SOURCES)).toContain('./machines/Overview.tsx');
  expect(Object.keys(SOURCES)).toContain('./seat/main.tsx');
  expect(SOURCES['./index.css']).toContain('ponistra-rail');
});

test('no screen holds a control, dialog, colour or word of its own beyond what remains', () => {
  const over: string[] = [];
  const counted: Record<string, number> = {};
  for (const [name, text] of Object.entries(SOURCES)) {
    const found = findings(name, text);
    if (found.length) counted[name] = found.length;
    if (found.length > (REMAINING[name] ?? 0)) over.push(...found);
  }
  expect(over).toEqual([]);
  expect(counted).toEqual(REMAINING);
});

test('the check finds what it is after', () => {
  const sample = [
    '<button type="button">',
    '<input value={x} />',
    'window.confirm(t("x"))',
    "className='text-red-500'",
    "color: '#ff0000'",
    '<p>Delete it</p>',
    '<span>{count} copies</span>',
    'aria-label="Close"',
    '<div className="overflow-x-auto">',
  ].join('\n');
  expect(findings('sample.tsx', sample)).toHaveLength(9);
  expect(findings('./controls.tsx', '<button type="button">')).toEqual([]);
  expect(findings('sample.tsx', '<Button tone="primary">{t("x")}</Button>')).toEqual([]);
  expect(findings('sample.tsx', '<span>{rate} MB/s</span>')).toEqual([]);
});
