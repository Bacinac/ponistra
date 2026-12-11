import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin, type UserConfig } from 'vite';

/** Lightning CSS stands in for light-dark() below its targets with variables that only a literal
 * color-scheme sets, which theme.css's `var(--scheme)` is not: every colour of the interface
 * would come out void, in the build alone. */
export function nativeLightDark(): Plugin {
  return {
    name: 'native-light-dark',
    apply: 'build',
    generateBundle(_, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type === 'asset' && String(file.source).includes('--lightningcss-')) {
          this.error(`${file.fileName} carries Lightning CSS's light-dark() stand-in`);
        }
      }
    },
  };
}

/** A page a machine serves loads the chosen language alone: `src/i18n` reads its dictionaries
 * from `dictionaries.page.ts`, and a build whose entry reaches one without asking fails. */
export function oneLanguage(): Plugin {
  const dictionary = /\/src\/i18n\/(?:hr|en)\.ts$/;
  return {
    name: 'one-language',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source === './dictionaries' && importer?.endsWith('/src/i18n/index.tsx')) {
        return fileURLToPath(new URL('./src/i18n/dictionaries.page.ts', import.meta.url));
      }
    },
    generateBundle(_, bundle) {
      const reached = new Set<string>();
      const reach = (fileName: string) => {
        const chunk = bundle[fileName];
        if (chunk?.type !== 'chunk' || reached.has(fileName)) return;
        reached.add(fileName);
        if (chunk.moduleIds.some((id) => dictionary.test(id))) {
          this.error(`${fileName} carries a language the page loads before one is chosen`);
        }
        chunk.imports.forEach(reach);
      };
      for (const chunk of Object.values(bundle)) {
        if (chunk.type === 'chunk' && chunk.isEntry) reach(chunk.fileName);
      }
    },
  };
}

/** React with its router stays one chunk of about 530 kB, which every page loads. */
export const CHUNK_LIMIT = 700;

/** A page a Ponistra OS agent embeds and serves at the root of its own origin under
 * `default-src 'self'` (ponistra-os `agent/API.md`): `<name>/index.html` built into
 * `dist-<name>/`, every asset a file named by its content, nothing inline. */
export function staticPage(name: 'machine' | 'seat'): UserConfig {
  const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
  return defineConfig({
    root: here(`./${name}`),
    base: '/',
    publicDir: false,
    // Tailwind's own pass targets browsers without light-dark(), so Vite's minifier alone takes
    // the CSS to cssTarget, the browsers that have it.
    plugins: [react(), tailwindcss({ optimize: false }), nativeLightDark(), oneLanguage()],
    build: {
      outDir: here(`./dist-${name}`),
      emptyOutDir: true,
      cssTarget: ['chrome123', 'edge123', 'firefox120', 'safari17.5', 'ios17.5'],
      assetsInlineLimit: 0,
      chunkSizeWarningLimit: CHUNK_LIMIT,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'react',
                test: /\/node_modules\/(?:react|react-dom|react-router|scheduler)\//,
              },
            ],
          },
        },
      },
    },
  });
}
