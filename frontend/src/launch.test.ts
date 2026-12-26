// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { forTheServer, ledTo, onlyPdfs } from './launchData';

describe('ledTo', () => {
  it('raises a marked desktop window in place but follows an explicit folder', () => {
    const start = 'https://ponistra.example/files?ponistraDesktop=files';
    expect(ledTo(start, '/f/one', 'files')).toBeNull();
    expect(ledTo('https://ponistra.example/?ponistraDesktop=main', '/mail', 'main')).toBeNull();
    expect(ledTo(start, '/f/one')).toBe('/files?ponistraDesktop=files');
    expect(ledTo('https://ponistra.example/f/two', '/f/one', 'files')).toBe('/f/two');
    expect(ledTo(start + '&add=new', '/f/one', 'files')).toBe(
      '/files?ponistraDesktop=files&add=new',
    );
  });

  it.each([
    ['mail', '/mail'],
    ['calendar', '/calendar'],
    ['projects', '/workspace'],
    ['main', '/'],
  ] as const)('keeps the active %s window on its current page', (role, path) => {
    const start =
      'https://ponistra.example' +
      path +
      '?ponistraDesktop=' +
      role +
      (role === 'main' ? '&ponistraPins=mail,calendar' : '');
    expect(ledTo(start, '/notes', role)).toBeNull();
    expect(ledTo(start + '&compose=1', '/notes', role)).toBe(
      new URL(start).pathname + new URL(start).search + '&compose=1',
    );
  });

  it('leads to the address a launch asks for, with its query', () => {
    expect(ledTo('https://ponistra.example/mail?mailto=mailto%3Aana%40x.hr', '/d/ugovor')).toBe(
      '/mail?mailto=mailto%3Aana%40x.hr',
    );
    expect(ledTo('https://ponistra.example/notes?new', '/')).toBe('/notes?new');
  });

  it('leaves the window where it is for the start of the app and where it is already', () => {
    expect(ledTo('https://ponistra.example/', '/d/ugovor')).toBeNull();
    expect(ledTo('https://ponistra.example/documents', '/documents')).toBeNull();
    expect(ledTo(undefined, '/')).toBeNull();
  });
});

describe('forTheServer', () => {
  it('knows the addresses the server answers from the pages of the app', () => {
    for (const path of [
      '/api/agents/authorize?client_id=x',
      '/dav/ana/',
      '/android/ponistra.apk',
      '/.well-known/oauth-authorization-server',
    ])
      expect(forTheServer(path)).toBe(true);
    for (const path of ['/', '/mail?mailto=x', '/agents/consent?request=x', '/api-notes', '/davor'])
      expect(forTheServer(path)).toBe(false);
  });
});

describe('onlyPdfs', () => {
  const file = (name: string, type: string) => new File(['%PDF'], name, { type });

  it('takes a launch whose every file is a PDF, by its type or its name', () => {
    expect(onlyPdfs({ files: [file('a.pdf', 'application/pdf')] })).toBe(true);
    expect(onlyPdfs({ files: [file('B.PDF', ''), file('c.pdf', 'application/pdf')] })).toBe(true);
  });

  it('leaves a launch with any other file, or with none, to the server', () => {
    expect(onlyPdfs({ files: [file('a.pdf', 'application/pdf'), file('b.docx', '')] })).toBe(false);
    expect(onlyPdfs({ files: [], target: 'https://ponistra.example/mail' })).toBe(false);
  });
});
