import { FolderInput, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ChoiceList, type ChoiceRow } from './choice';
import { useChoice } from './choosing';
import { MoveDialog } from './dialogs';
import { FavouriteButton, FavouriteItem } from './favourites';
import { useFavouriteMarks, errorMessage, nodeHref, useToTrash } from './tree';
import { Frame, Loading } from './frame';
import { useI18n } from './i18n';
import { ActionsMenu, MenuItem } from './menu';
import { useNewNote, useNotes, type Note } from './notesData';
import { Failure } from './treeParts';
import { Button, IconButton } from './controls';

function NoteCard({ note, opener }: { note: Note; opener: ChoiceRow['opener'] }) {
  const { t, formatDate } = useI18n();
  const marks = useFavouriteMarks();
  const toTrash = useToTrash();
  const failed = toTrash.error ?? marks.change.error;
  return (
    <>
      <Link
        {...opener}
        to={nodeHref(note)}
        className="min-w-0 pr-16 font-semibold break-words after:absolute after:inset-0"
      >
        {note.title}
      </Link>
      {note.excerpt && (
        <p className="line-clamp-4 text-sm break-words text-muted">{note.excerpt}</p>
      )}
      <span className="mt-auto text-xs text-muted">{formatDate(note.updated_at)}</span>
      {failed && <span className="text-xs text-danger">{errorMessage(failed, t)}</span>}
      <div className="absolute top-2 right-2 z-10 flex items-center">
        <FavouriteButton id={note.id} />
        <ActionsMenu>
          <NoteItems notes={[note]} marks={marks} toTrash={toTrash} />
        </ActionsMenu>
      </div>
    </>
  );
}

function NoteItems({
  notes,
  marks,
  toTrash,
}: {
  notes: Note[];
  marks: ReturnType<typeof useFavouriteMarks>;
  toTrash: ReturnType<typeof useToTrash>;
}) {
  const { t } = useI18n();
  return (
    <>
      <FavouriteItem nodes={notes} marks={marks} />
      <MenuItem
        icon={Trash2}
        label={t('tree.toTrash')}
        disabled={toTrash.isPending}
        onSelect={() => toTrash.mutate(notes.map((note) => note.id))}
      />
    </>
  );
}

export function NotesPage() {
  const { t } = useI18n();
  const notes = useNotes();
  const make = useNewNote();
  const [params] = useSearchParams();
  const asked = params.has('new');
  const made = useRef(false);
  const shown = notes.data?.notes ?? [];
  const choice = useChoice(shown.map((note) => note.id));
  const toTrash = useToTrash();
  const marks = useFavouriteMarks();
  const done = { onSuccess: () => choice.choose([]) };
  const [moving, setMoving] = useState<Note[] | null>(null);
  useEffect(() => {
    if (!asked || made.current) return;
    made.current = true;
    make.mutate({});
  }, [asked, make]);
  return (
    <Frame title={t('notes.title')}>
      <section className="flex w-full max-w-5xl flex-col gap-4">
        <div>
          <Button onClick={() => make.mutate({})} disabled={make.isPending} tone="primary">
            <Plus size={16} aria-hidden />
            {t('notes.new')}
          </Button>
        </div>
        {make.error && <p className="text-sm text-danger">{errorMessage(make.error, t)}</p>}
        {toTrash.error && <p className="text-sm text-danger">{errorMessage(toTrash.error, t)}</p>}
        {notes.isPending ? (
          <Loading />
        ) : notes.isError ? (
          <Failure error={notes.error} />
        ) : shown.length === 0 ? (
          <p className="text-muted">{t('notes.empty')}</p>
        ) : (
          <ChoiceList
            items={shown}
            idOf={(note) => note.id}
            choice={choice}
            label={t('notes.title')}
            shape="tiles"
            className="grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
            rowClass={(_, picked) =>
              `flex min-h-32 flex-col gap-1 rounded-lg border p-3 shadow-sm hover:border-accent ${picked ? 'border-accent bg-selected' : 'border-line bg-raised'}`
            }
            menu={(on) => <NoteItems notes={on} marks={marks} toTrash={toTrash} />}
            onRemove={(chosen) =>
              toTrash.mutate(
                chosen.map((note) => note.id),
                done,
              )
            }
            bar={(chosen) => (
              <>
                <IconButton label={t('tree.move')} onClick={() => setMoving(chosen)}>
                  <FolderInput size={16} aria-hidden />
                </IconButton>
                <IconButton
                  label={t('tree.toTrash')}
                  disabled={toTrash.isPending}
                  onClick={() =>
                    toTrash.mutate(
                      chosen.map((note) => note.id),
                      done,
                    )
                  }
                >
                  <Trash2 size={16} aria-hidden />
                </IconButton>
              </>
            )}
          >
            {(note, row) => <NoteCard note={note} opener={row.opener} />}
          </ChoiceList>
        )}
        {moving && (
          <MoveDialog
            nodes={moving}
            onClose={() => {
              setMoving(null);
              choice.choose([]);
            }}
          />
        )}
      </section>
    </Frame>
  );
}
