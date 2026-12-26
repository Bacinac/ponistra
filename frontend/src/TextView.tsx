import { defaultKeymap } from '@codemirror/commands';
import { LanguageDescription, syntaxHighlighting } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search';
import { Compartment, EditorState } from '@codemirror/state';
import {
  drawSelection,
  EditorView,
  highlightSpecialChars,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { getJson } from './api';
import { Loading } from './frame';
import { useI18n } from './i18n';
import { look, PHRASES, style } from './textLook';
import { nodeKey } from './tree';
import { Failure } from './treeParts';
import { Status } from './controls';

interface Shown {
  text: string;
  encoding: string;
  truncated: boolean;
}

/** A text file read-only, with line numbers, search and highlighting by its name; its first
 * `most` bytes where they are given. */
export default function TextView({
  nodeId,
  name,
  most,
}: {
  nodeId: string;
  name: string;
  most?: number;
}) {
  const { t } = useI18n();
  const shown = useQuery({
    queryKey: [...nodeKey(nodeId), 'text', most],
    queryFn: () =>
      getJson<Shown>(`/api/nodes/${nodeId}/text${most === undefined ? '' : `?most=${most}`}`),
  });
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!shown.data || !host.current) return;
    const language = new Compartment();
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: shown.data.text,
        extensions: [
          lineNumbers(),
          highlightSpecialChars(),
          drawSelection(),
          highlightSelectionMatches(),
          search({ top: true }),
          keymap.of([...searchKeymap, ...defaultKeymap]),
          EditorState.readOnly.of(true),
          EditorState.phrases.of(
            Object.fromEntries(Object.entries(PHRASES).map(([phrase, key]) => [phrase, t(key)])),
          ),
          syntaxHighlighting(style),
          look,
          language.of([]),
        ],
      }),
    });
    let gone = false;
    void LanguageDescription.matchFilename(languages, name)
      ?.load()
      .then((support) => {
        if (!gone) view.dispatch({ effects: language.reconfigure(support) });
      });
    return () => {
      gone = true;
      view.destroy();
    };
  }, [shown.data, name, t]);

  if (shown.isPending) return <Loading />;
  if (shown.isError) return <Failure error={shown.error} />;
  return (
    <div className="flex h-full flex-col">
      <div ref={host} className="min-h-0 flex-1" />
      <p className="flex items-center gap-4 border-t border-line px-3 py-1 text-xs text-muted">
        <span>{shown.data.encoding}</span>
        {shown.data.truncated && <Status state="warning" label={t('text.truncated')} size={14} />}
      </p>
    </div>
  );
}
