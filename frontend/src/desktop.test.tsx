import {
  CalendarDays,
  FolderKanban,
  FolderTree,
  Globe,
  Mail,
  MessagesSquare,
  MonitorCog,
  Sun,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { desktopPaths } from './desktop';
import { MODULES } from './modules';

const icons = import.meta.glob<string>('./assets/brand/desktop/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const drawn = (Icon: LucideIcon) =>
  [...renderToStaticMarkup(<Icon />).matchAll(/<(path|circle|rect)\b([^>]*?)\/?>/g)].map(
    ([, tag, attributes]) =>
      `<${tag} ${attributes
        .trim()
        .split(/\s+(?=[a-z-]+=)/)
        .filter((each) => !each.startsWith('class='))
        .join(' ')}/>`,
  );

test.each<[string, LucideIcon]>([
  ['ponistra', Sun],
  ['calendar', CalendarDays],
  ['mail', Mail],
  ['chat', MessagesSquare],
  ['files', FolderTree],
  ['projects', FolderKanban],
  ['computers', MonitorCog],
  ['links', Globe],
])('the taskbar draws the %s window by its rail icon', (name, Icon) => {
  const svg = icons[`./assets/brand/desktop/${name}.svg`];
  expect(svg).toBeTruthy();
  for (const shape of drawn(Icon)) expect(svg).toContain(shape);
});

test('every module of the rail has a window of its own', () => {
  for (const { id, to } of MODULES)
    expect(id === 'today' ? desktopPaths.main : desktopPaths[id]).toBe(to);
});
