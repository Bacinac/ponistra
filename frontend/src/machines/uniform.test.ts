import { expect, test } from 'vitest';

// The machine's page and the seat screen take every control from the shared kit (controls.tsx,
// dialogs.tsx, headed.tsx, choice.tsx), every colour from theme.css's tokens and every word from
// i18n, so that the same thing looks and works the same on every screen.
const SOURCES = {
  ...import.meta.glob<string>(['./**/*.{ts,tsx,css}', '!./**/*.test.{ts,tsx}'], {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
  ...import.meta.glob<string>(['../seat/**/*.{ts,tsx,css}', '!../seat/**/*.test.{ts,tsx}'], {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
};

interface Rule {
  why: string;
  pattern: RegExp;
}

const RULES: Rule[] = [
  {
    why: 'a raw control: take Button, IconButton, LinkButton, Input, Select, TextArea, Check, Radio, Slider, Segmented or Tabs from controls.tsx, Modal or ConfirmDialog from dialogs.tsx, useFilePicker from upload.tsx',
    pattern: /<(button|input|select|textarea|dialog)[\s>/]/g,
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

function findings(name: string, text: string) {
  const found: string[] = [];
  const code = name.endsWith('.css') ? text : text.replace(/^\s*(\/\/|\/?\*).*$/gm, '');
  for (const { why, pattern } of RULES) {
    for (const match of code.matchAll(pattern)) {
      if (ALLOWED.some((allowed) => allowed.test(match[0]))) continue;
      const line = code.slice(0, match.index).split('\n').length;
      found.push(`${name}:${line} ${match[0].trim().slice(0, 60)} — ${why}`);
    }
  }
  return found;
}

test('the sources are read', () => {
  expect(Object.keys(SOURCES).length).toBeGreaterThan(40);
});

test("the machine's page and the seat screen hold no control, dialog, colour or word of their own", () => {
  const found = Object.entries(SOURCES).flatMap(([name, text]) => findings(name, text));
  expect(found).toEqual([]);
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
  ].join('\n');
  expect(findings('sample.tsx', sample)).toHaveLength(8);
  expect(findings('sample.tsx', '<Button tone="primary">{t("x")}</Button>')).toEqual([]);
  expect(findings('sample.tsx', '<span>{rate} MB/s</span>')).toEqual([]);
});
