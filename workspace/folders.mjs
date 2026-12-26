import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const RETIRED = '_archive';

const repos = (directory) =>
  readdirSync(directory, { withFileTypes: true }).filter(
    (each) =>
      each.isDirectory() &&
      !each.name.startsWith('.') &&
      existsSync(join(directory, each.name, '.git')),
  );

const grouped = (directory) =>
  readdirSync(directory, { withFileTypes: true }).filter(
    (each) =>
      each.isDirectory() &&
      each.name.startsWith('_') &&
      each.name !== RETIRED &&
      !existsSync(join(directory, each.name, '.git')),
  );

/** The project folders under `root`: each git repository beside it, and each in a folder whose name
 * starts with `_`, which holds what is not a product (`_tools/public-gate`), but for the retired. */
export const projectFolders = (root) => {
  if (!root || !existsSync(root)) return [];
  const found = repos(root).map((each) => ({ name: each.name, path: join(root, each.name) }));
  for (const group of grouped(root))
    for (const each of repos(join(root, group.name)))
      found.push({ name: each.name, path: join(root, group.name, each.name) });
  return found.sort((a, b) => a.name.localeCompare(b.name));
};
