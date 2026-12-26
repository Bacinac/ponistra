import { useEffect, useState, type ReactNode } from 'react';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import type { Display, DisplayMode, Output } from '../machines/contract';
import { Page, Unread } from './rows';
import { useAction, useSetting } from './seatData';
import { Problem } from '../machines/parts';
import { Picker } from '../dialogs';
import { Check, Button } from '../controls';

const DISPLAY = ['seat', 'display'] as const;

const SCALES = [1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const ROTATIONS = [0, 90, 180, 270];
const PLACES = ['right', 'left', 'above', 'below'] as const;
type Place = (typeof PLACES)[number];

type Change = Pick<
  Output,
  'name' | 'enabled' | 'width' | 'height' | 'refresh' | 'x' | 'y' | 'scale' | 'rotation'
>;

function change(output: Output, edit: Partial<Change> = {}): Change {
  const { name, enabled, width, height, refresh, x, y, scale, rotation } = output;
  return { name, enabled, width, height, refresh, x, y, scale, rotation, ...edit };
}

/** The output's size in the desktop, in logical pixels after its scale and rotation. */
function extent(output: Change) {
  const width = Math.round(output.width / output.scale);
  const height = Math.round(output.height / output.scale);
  return output.rotation % 180 ? { width: height, height: width } : { width, height };
}

/** The changes that put each output as given, the whole desktop shifted to start at 0, 0. */
function arranged(outputs: Output[], edited: Change): Change[] {
  const next = outputs.map((each) => (each.name === edited.name ? edited : change(each)));
  const before = outputs.find((o) => o.name === edited.name);
  if (before?.enabled && edited.enabled && !sameSize(extent(before), extent(edited))) {
    const dx = extent(edited).width - extent(before).width;
    const dy = extent(edited).height - extent(before).height;
    for (const other of next) {
      if (!other.enabled || other.name === edited.name) continue;
      if (other.x >= before.x + extent(before).width) other.x += dx;
      if (other.y >= before.y + extent(before).height) other.y += dy;
    }
  }
  const shown = next.filter((each) => each.enabled);
  const left = Math.min(...shown.map((each) => each.x));
  const top = Math.min(...shown.map((each) => each.y));
  return next
    .map((each) => (each.enabled ? { ...each, x: each.x - left, y: each.y - top } : each))
    .filter((each, at) => {
      const before = outputs[at];
      return each.name === edited.name || each.x !== before.x || each.y !== before.y;
    });
}

function placed(output: Change, anchor: Output, place: Place): Change {
  const own = extent(output);
  const other = extent(anchor);
  const at = {
    right: { x: anchor.x + other.width, y: anchor.y },
    left: { x: anchor.x - own.width, y: anchor.y },
    above: { x: anchor.x, y: anchor.y - own.height },
    below: { x: anchor.x, y: anchor.y + other.height },
  }[place];
  return { ...output, ...at };
}

function placeOf(output: Output, anchor: Output): Place {
  const own = extent(output);
  const other = extent(anchor);
  if (output.x >= anchor.x + other.width) return 'right';
  if (output.x + own.width <= anchor.x) return 'left';
  if (output.y + own.height <= anchor.y) return 'above';
  return 'below';
}

function sameSize(a: { width: number; height: number }, b: { width: number; height: number }) {
  return a.width === b.width && a.height === b.height;
}

function best(modes: DisplayMode[]): DisplayMode | undefined {
  return modes.find((mode) => mode.preferred) ?? modes[0];
}

function screenName(output: Output) {
  return output.description || [output.make, output.model].filter(Boolean).join(' ') || output.name;
}

function placements(output: Change, others: Output[]) {
  return others.flatMap((anchor) =>
    PLACES.map((place) => ({ anchor, place, next: placed(output, anchor, place) })).filter(
      ({ next }) =>
        !others.some(
          (other) =>
            next.x < other.x + extent(other).width &&
            next.x + extent(next).width > other.x &&
            next.y < other.y + extent(other).height &&
            next.y + extent(next).height > other.y,
        ),
    ),
  );
}

function Arrangement({
  outputs,
  active,
  select,
  apply,
  busy,
}: {
  outputs: Output[];
  active: Output;
  select: (name: string) => void;
  apply: (edited: Change) => void;
  busy: boolean;
}) {
  const { t, formatNumber } = useI18n();
  const [drag, setDrag] = useState<{
    name: string;
    id: number;
    x: number;
    y: number;
    dx: number;
    dy: number;
  }>();
  const left = Math.min(...outputs.map((o) => o.x));
  const top = Math.min(...outputs.map((o) => o.y));
  const width = Math.max(...outputs.map((o) => o.x + extent(o).width)) - left;
  const height = Math.max(...outputs.map((o) => o.y + extent(o).height)) - top;
  if (!width || !height) return null;
  const movable = !busy && outputs.length > 1;
  return (
    <div role="group" aria-label={t('seat.display.arrangement')} className="seat-arrangement">
      <div
        className="relative w-full"
        style={{ aspectRatio: width / height, maxWidth: (188 * width) / height }}
      >
        {outputs.map((output, i) => {
          const { width: w, height: h } = extent(output);
          const moving = drag?.name === output.name ? drag : undefined;
          const name = screenName(output);
          return (
            <Button
              key={output.name}
              aria-pressed={active.name === output.name}
              aria-label={name}
              title={name}
              disabled={busy}
              className="seat-monitor"
              style={{
                left: `${(100 * (output.x - left)) / width}%`,
                top: `${(100 * (output.y - top)) / height}%`,
                width: `${(100 * w) / width}%`,
                height: `${(100 * h) / height}%`,
                cursor: moving ? 'grabbing' : movable ? 'grab' : 'pointer',
                touchAction: movable ? 'none' : 'auto',
                transform: moving && `translate(${moving.dx}px,${moving.dy}px)`,
                zIndex: moving ? 2 : active.name === output.name ? 1 : 0,
              }}
              onClick={() => select(output.name)}
              onPointerDown={(e) => {
                if (!movable || e.button !== 0 || !e.isPrimary) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                setDrag({
                  name: output.name,
                  id: e.pointerId,
                  x: e.clientX,
                  y: e.clientY,
                  dx: 0,
                  dy: 0,
                });
              }}
              onPointerMove={(e) => {
                if (moving?.id === e.pointerId)
                  setDrag({ ...moving, dx: e.clientX - moving.x, dy: e.clientY - moving.y });
              }}
              onLostPointerCapture={() => setDrag(undefined)}
              onPointerUp={(e) => {
                if (!moving || moving.id !== e.pointerId) return;
                setDrag(undefined);
                const dx = e.clientX - moving.x,
                  dy = e.clientY - moving.y;
                if (!movable || Math.hypot(dx, dy) < 6) return;
                const scale = e.currentTarget.getBoundingClientRect().width / w;
                const distance = (o: Change) =>
                  Math.hypot((o.x - output.x) * scale - dx, (o.y - output.y) * scale - dy);
                const options = placements(
                  change(output),
                  outputs.filter((o) => o.name !== output.name),
                );
                const target = options.sort((a, b) => distance(a.next) - distance(b.next))[0]?.next;
                if (target && distance(target) < distance(output)) apply(target);
              }}
            >
              <strong>{formatNumber(i + 1)}</strong>
              <span>{output.name}</span>
            </Button>
          );
        })}
      </div>
    </div>
  );
}

export function DisplayPage() {
  const { t } = useI18n();
  const display = useSetting<Display>('display');
  return (
    <Page title={t('seat.page.display')}>
      {display.data ? <DisplayParts display={display.data} /> : <Unread error={display.error} />}
    </Page>
  );
}

function DisplayParts({ display }: { display: Display }) {
  const { t } = useI18n();
  const save = useAction(DISPLAY);
  const outputs = display.outputs ?? [];
  const [selected, select] = useState('');
  const visible = outputs.filter((o) => o.enabled);
  const active = visible.find((o) => o.name === selected) ?? visible[0];
  const waiting = !!display.pending;
  const busy = waiting || save.isPending;
  const apply = (changes: Change[]) =>
    save.mutate({
      path: 'display',
      method: 'PUT',
      body: { outputs: changes },
      own: { 409: 'seat.display.waiting' },
    });
  const autoRotate = (
    <Check
      label={t('seat.display.rotation')}
      checked={display.auto_rotate === 'auto'}
      disabled={busy}
      onChange={(on) =>
        save.mutate({
          path: 'display',
          method: 'PUT',
          body: { auto_rotate: on ? 'auto' : 'off' },
        })
      }
    />
  );
  return (
    <>
      {display.pending && <Keep expiresAt={display.pending.expires_at} />}
      <Problem message={save.message} />
      {active && (
        <Arrangement
          key={visible.map((o) => o.name).join(',')}
          outputs={visible}
          active={active}
          select={select}
          busy={busy}
          apply={(edited) => apply(arranged(outputs, edited))}
        />
      )}
      {outputs
        .filter((o) => !o.enabled || o === active)
        .map((output) => (
          <Screen
            key={output.name}
            output={output}
            outputs={outputs}
            busy={busy}
            apply={(edited) => apply(arranged(outputs, edited))}
            autoRotate={output.internal ? autoRotate : null}
          />
        ))}
    </>
  );
}

function Screen({
  output,
  outputs,
  busy,
  apply,
  autoRotate,
}: {
  output: Output;
  outputs: Output[];
  busy: boolean;
  apply: (edited: Change) => void;
  autoRotate: ReactNode;
}) {
  const { t, formatNumber } = useI18n();
  const modes = output.modes ?? [];
  const others = outputs.filter((each) => each.name !== output.name && each.enabled);
  const anchor = others[0];
  const name = screenName(output);
  const choices = placements(change(output), others);
  const sizes = modes.filter(
    (mode, at) => modes.findIndex((other) => sameSize(other, mode)) === at,
  );
  const rates = modes.filter((mode) => sameSize(mode, output));
  const scales = [...new Set([...SCALES, output.scale])].sort((a, b) => a - b);
  const hz = (refresh: number) => `${formatNumber(Math.round(refresh * 100) / 100)} Hz`;
  const fastest = (width: number, height: number) =>
    modes
      .filter((mode) => sameSize(mode, { width, height }))
      .reduce((a, b) => (b.refresh > a.refresh ? b : a));

  const turnOn = (on: boolean) => {
    if (!on) return apply(change(output, { enabled: false }));
    const mode = best(modes);
    if (!mode) return;
    const shown = change(output, {
      enabled: true,
      width: mode.width,
      height: mode.height,
      refresh: mode.refresh,
      scale: output.scale || 1,
    });
    apply(anchor ? placed(shown, rightmost(others), 'right') : { ...shown, x: 0, y: 0 });
  };

  return (
    <Headed heading={output.internal ? `${t('seat.display.internal')} · ${name}` : name}>
      <Check
        label={t('seat.display.enabled')}
        checked={output.enabled}
        disabled={busy || (output.enabled ? others.length === 0 : !modes.length)}
        onChange={turnOn}
      />
      {output.enabled && autoRotate}
      {output.enabled && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Picker
            label={t('seat.display.resolution')}
            value={`${output.width}x${output.height}`}
            options={sizes.map(
              (mode) =>
                [
                  `${mode.width}x${mode.height}`,
                  `${mode.width} × ${mode.height}${mode.preferred ? ` (${t('seat.display.preferred')})` : ''}`,
                ] as const,
            )}
            disabled={busy}
            onChange={(size) => {
              const [width, height] = size.split('x').map(Number);
              const mode = fastest(width, height);
              apply(change(output, { width, height, refresh: mode.refresh }));
            }}
          />
          <Picker
            label={t('seat.display.refresh')}
            value={output.refresh}
            options={rates.map((mode) => [mode.refresh, hz(mode.refresh)] as const)}
            disabled={busy}
            onChange={(refresh) => apply(change(output, { refresh }))}
          />
          <Picker
            label={t('seat.display.scale')}
            value={output.scale}
            options={scales.map((scale) => [scale, `${formatNumber(scale * 100)} %`] as const)}
            disabled={busy}
            onChange={(scale) => apply(change(output, { scale }))}
          />
          <Picker
            label={t('seat.display.rotate')}
            value={output.rotation}
            options={ROTATIONS.map((rotation) => [rotation, `${rotation}°`] as const)}
            disabled={busy}
            onChange={(rotation) => apply(change(output, { rotation }))}
          />
          {anchor && others.length === 1 && (
            <Picker
              label={t('seat.display.place').replace('{screen}', anchor.description || anchor.name)}
              value={placeOf(output, anchor)}
              options={PLACES.map((place) => [place, t(`seat.display.place.${place}`)] as const)}
              disabled={busy}
              onChange={(place) => apply(placed(change(output), anchor, place))}
            />
          )}
          {others.length > 1 && (
            <Picker
              label={t('seat.display.arrangement')}
              value={String(
                choices.findIndex(({ next }) => next.x === output.x && next.y === output.y),
              )}
              options={choices.map(
                ({ anchor, place }, i) =>
                  [
                    String(i),
                    `${t(`seat.display.place.${place}`)} · ${screenName(anchor)}`,
                  ] as const,
              )}
              disabled={busy}
              onChange={(v) => apply(choices[Number(v)].next)}
            />
          )}
        </div>
      )}
    </Headed>
  );
}

function rightmost(outputs: Output[]): Output {
  return outputs.reduce((a, b) => (b.x + extent(b).width > a.x + extent(a).width ? b : a));
}

/** A change of the screens holds only once confirmed: one the screen cannot show is taken back
 * by itself, so no one is left before a black screen. */
function Keep({ expiresAt }: { expiresAt: string }) {
  const { t } = useI18n();
  const keep = useAction(DISPLAY);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 1000));
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 rounded border border-accent bg-raised px-3 py-2.5"
    >
      <span className="flex-1 text-sm font-medium">
        {t('seat.display.keepAsk')}{' '}
        <span className="font-normal text-muted tabular-nums">
          {t('seat.display.revertsIn').replace('{seconds}', String(seconds))}
        </span>
      </span>
      <Button
        tone="primary"
        disabled={keep.isPending}
        onClick={() => keep.mutate({ path: 'display/confirm', body: {} })}
      >
        {t('seat.display.keep')}
      </Button>
      <Problem message={keep.message} />
    </div>
  );
}
