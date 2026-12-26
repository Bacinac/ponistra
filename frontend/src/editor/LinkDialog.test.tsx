// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NodeSelection, EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { afterEach, expect, test } from 'vitest';
import { I18nProvider } from '../i18n/provider';
import { AltDialog, LinkDialog } from './LinkDialog';
import { schema } from './schema';

const views: EditorView[] = [];
afterEach(() => {
  cleanup();
  views.splice(0).forEach((view) => view.destroy());
});

function viewOf(state: EditorState): EditorView {
  const view = new EditorView(document.body.appendChild(document.createElement('div')), { state });
  views.push(view);
  return view;
}

test('a link is saved only once its text or address changes', async () => {
  const doc = schema.node('doc', null, [schema.node('paragraph', null, [schema.text('Ponistra')])]);
  const state = EditorState.create({ doc });
  const view = viewOf(state.apply(state.tr.setSelection(TextSelection.create(doc, 1, 9))));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider>
        <LinkDialog view={view} onClose={() => {}} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  const save = screen.getByRole('button', { name: 'Spremi' });
  expect(save).toHaveProperty('disabled', true);
  await userEvent.type(screen.getByLabelText('Adresa'), 'https://ponistra.example.com');
  expect(save).toHaveProperty('disabled', false);
});

test("an image's description is saved only once it changes", async () => {
  const doc = schema.node('doc', null, [schema.node('image', { alt: 'Logo' })]);
  const state = EditorState.create({ doc });
  const view = viewOf(state.apply(state.tr.setSelection(NodeSelection.create(doc, 0))));
  render(
    <I18nProvider>
      <AltDialog view={view} onClose={() => {}} />
    </I18nProvider>,
  );
  const save = screen.getByRole('button', { name: 'Spremi' });
  expect(save).toHaveProperty('disabled', true);
  await userEvent.type(screen.getByRole('textbox'), ' tvrtke');
  expect(save).toHaveProperty('disabled', false);
});
