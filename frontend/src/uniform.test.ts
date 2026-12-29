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
const KIT = new Set(['./controls.tsx', './headed.tsx', './upload.tsx']);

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
    // Not a method of its own object (an install event's `prompt()`) nor its declaration.
    pattern: /(?<![.\w])(window\.)?(confirm|alert|prompt)\((?!\)\s*:)/g,
  },
  {
    why: 'a colour of its own: take a token from theme.css (text-danger, bg-panel, var(--line)…)',
    pattern:
      /#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?|oklch)\(|\b(bg|text|border|fill|stroke|ring|outline|accent|from|to|via|decoration)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)\b/g,
  },
  {
    why: 'a link styled by hand: take TextLink from controls.tsx',
    pattern: /\btext-link hover:underline\b/g,
    kit: true,
  },
  {
    why: 'a link underlined by hand: take TextLink from controls.tsx',
    pattern: /<(Link|NavLink|a)\b[^>]*className="[^"]*(?<![:\w-])underline\b/g,
    kit: true,
  },
  {
    why: 'a spinner of its own: take Status with state="busy" or Button with busy from controls.tsx',
    pattern: /\banimate-spin\b/g,
    kit: true,
  },
  {
    why: 'a small capitals heading of its own: take SectionLabel from headed.tsx',
    pattern: /\buppercase\b[^"'`]*\btracking-|\btracking-[^"'`]*\buppercase\b/g,
    kit: true,
  },
  {
    why: 'an icon off the scale: 12, 14, 16, 18 or 20 in the interface, 32, 48 or 64 for a picture of a thing',
    pattern: /\bsize=\{(?!(12|14|16|18|20|32|48|64)\})\d+\}/g,
  },
  {
    why: 'an icon from another set: every icon comes from lucide-react',
    pattern: /from ['"](react-icons|@heroicons|@tabler|@phosphor-icons|@mui\/icons-material)/g,
  },
  {
    why: 'a type off the scale: sizes from text-xs to text-2xl, weights font-medium and font-semibold',
    pattern: /\btext-\[[\d.]+(px|rem)\]|\bfont-(bold|extrabold|black|light|extralight|thin)\b/g,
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
  /^\}\s*\(?(GB|MB\/s|Mb\/s|cm)\)?\s*<\/$/,
];

// What still stands where the shared kit, tokens and i18n came later, by file. A number may only
// fall: a file that shows fewer findings is lowered here in the same change, and one that reaches
// none leaves the list.
const REMAINING: Record<string, number> = {
  './Brand.tsx': 2,
  './SearchPage.tsx': 1,
  './calendar.tsx': 5,
  './chatFiles.tsx': 1,
  './dialogs.tsx': 3,
  './emojiPicker.tsx': 1,
  './frame.tsx': 4,
  './index.css': 13,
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
  expect(findings('sample.tsx', '<span>{width} cm</span>')).toEqual([]);
  expect(findings('sample.tsx', 'prompt(): Promise<void>;\nawait asked.prompt();')).toEqual([]);
  expect(findings('sample.tsx', 'prompt("x")')).toHaveLength(1);
  const shown = [
    '<a className="text-link hover:underline">',
    '<LoaderCircle className="animate-spin" />',
    '<h3 className="text-xs uppercase tracking-wide">',
    '<Bot size={19} />',
    "import { X } from 'react-icons/fa';",
    '<p className="text-[13px] font-bold">',
  ].join('\n');
  expect(findings('sample.tsx', shown)).toHaveLength(7);
  expect(
    findings('sample.tsx', '<X size={14} /><File size={48} /><code className="text-[0.9em]">'),
  ).toEqual([]);
});
