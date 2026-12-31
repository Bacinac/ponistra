import assert from 'node:assert/strict';
import test from 'node:test';
import { resumesChat, stopsChat } from './directives.mjs';

test('the word to go on is an order alone, ahead of one or after a lead-in', () => {
  for (const text of [
    'nastavi',
    'Nastavi!',
    'Nastavi sa svim i popravi ovo.',
    'ok, nastavi',
    'OK nastavi',
    'a sam nastavi automatski',
    'zanemari prethodnu poruku i nastavi',
    'da, nastavi',
    'dobro, onda samo nastavi',
    'ajde nastavi gdje si stao',
    'Pogledao sam. Nastavi po planu.',
    'resume',
    'ok, continue',
    'ignore the previous message and continue',
    'please continue with the round',
    'nastavi, a „stani“ sam napisao greškom',
  ])
    assert.equal(resumesChat(text), true, text);
});

test('a stop holds through a word to go on that is no order', () => {
  for (const text of [
    '',
    'nemoj nastaviti',
    'ne nastavi',
    'nemoj, ne nastavi dok ne javim',
    'da nastavi?',
    'nastavi?',
    'ok, nastavi?',
    'hoćeš li da nastavi',
    'da nastavi',
    'neka nastavi drugi chat',
    'ako nastavi ovako, javi',
    'nastavio je sam',
    'nastavit ću sutra',
    'napisao sam „nastavi“ greškom',
    'rekao je "ok, nastavi" pa je stalo',
    '> nastavi\nšto je ovo',
    'u kodu piše `nastavi`',
    'do not continue',
    "don't resume yet",
    'should it continue?',
    'što se dogodilo?',
    'nastavi s ovim. Može?',
  ])
    assert.equal(resumesChat(text), false, text);
});

test('a stop is the first word of the message only', () => {
  for (const text of ['stani', 'staaaaani odmah!', 'STOP', 'zaustavi, pa nastavi sutra'])
    assert.equal(stopsChat(text), true, text);
  for (const text of ['nemoj stati', 'ok, nastavi', 'stanica je daleko'])
    assert.equal(stopsChat(text), false, text);
});
