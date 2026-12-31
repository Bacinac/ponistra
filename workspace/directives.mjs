// The owner's two words that hold a chat and let it go again, read from a message of theirs. A stop
// is the message's first word. The word to go on may follow a lead-in ("ok, nastavi", "zanemari
// prethodnu poruku i nastavi"), and counts only as an order: never negated, asked, conditional,
// reported of someone else or quoted, since a chat let go by mistake works against its owner's stop.

const stops = /^(?:st+a+n+i+|stop+|zaustavi)(?=$|[\s!.,;:–—-])/iu;

export const stopsChat = (text) => stops.test(text);

const WORD = /[\p{L}\p{N}'’]+/gu;
const ORDER = new Set(['nastavi', 'nastavite', 'resume', 'continue']);
// Words that may stand between the start of a clause and the order.
const LEAD = new Set(
  (
    'ok okej okay dobro može moze super odlično odlicno važi vazi u redu ajde hajde daj dajte molim ' +
    'te vas onda sad sada samo slobodno sam sama sami ti vi dakle znači znaci evo eto pa a i te ' +
    'please yes yep sure fine good great alright right now then just so and you go ahead'
  ).split(' '),
);
// A sentence that holds one of these before the order gives none.
const HELD = new Set(
  (
    'ne nemoj nemojte nikad nikada nikako neće nece nećeš neces nećemo necemo nisam nisi nije ' +
    'ako kad kada dok čim cim hoće hoce hoćeš hoces hoćemo hocemo li neka ' +
    "not don't dont never no cannot can't cant won't wont if when whether should shall unless"
  ).split(' '),
);
// "da nastavi" tells of going on, "da, nastavi" orders it: held only within the order's own clause.
const TOLD = new Set(['da', 'to', 'that']);
// What joins an order to a clause before it: "zanemari prethodnu poruku i nastavi".
const JOINS = new Set(['i', 'pa', 'te', 'and', 'then']);

// The message without what its owner only cites: quoted lines, code and words in quotation marks.
// A mark never closed takes the rest of its line with it.
const unquoted = (text) =>
  text
    .replace(/^\s*>.*$/gmu, ' ')
    .replace(/```[\s\S]*?(?:```|$)/gu, ' ')
    .replace(/`[^`\n]*(?:`|$)/gmu, ' ')
    .replace(/[„“”"«»][^„“”"«»\n]*(?:[„“”"«»]|$)/gmu, ' ')
    .replace(/(^|[\s(])['‘][^'’\n]*(?:['’](?![\p{L}\p{N}])|$)/gmu, '$1 ');

const ordered = (clause, earlier) => {
  const words = clause.toLowerCase().match(WORD) ?? [];
  const at = words.findIndex((word) => ORDER.has(word));
  if (at < 0) return false;
  const before = words.slice(0, at);
  if ([...earlier, ...before].some((word) => HELD.has(word))) return false;
  if (before.some((word) => TOLD.has(word))) return false;
  // After a joining word the order stands on its own, whatever the clause said before it.
  const joined = before.findLastIndex((word) => JOINS.has(word));
  return before.slice(joined + 1).every((word) => LEAD.has(word));
};

export const resumesChat = (text) => {
  const said = unquoted(text).trim();
  if (!said || said.endsWith('?')) return false;
  // Each sentence with its end mark, so one asked as a question is known.
  for (const [sentence] of said.matchAll(/[^.!?\n]+[.!?]*/gu)) {
    if (sentence.trimEnd().endsWith('?')) continue;
    const earlier = [];
    for (const clause of sentence.split(/[,;:–—]| - /u)) {
      if (ordered(clause, earlier)) return true;
      earlier.push(...(clause.toLowerCase().match(WORD) ?? []));
    }
  }
  return false;
};
