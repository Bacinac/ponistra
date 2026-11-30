import { useEffect, useState } from 'react';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { primaryButton } from '../styles';
import type { Display, Mode, Output, Rotation } from './api';
import { Check, Choice, Page, Problem, Unread, useAction, useSetting } from './rows';

const DISPLAY = ['seat', 'display'] as const;

const SCALES = [1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const ROTATIONS: Rotation[] = [0, 90, 180, 270];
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

function best(modes: Mode[]): Mode | undefined {
  return modes.find((mode) => mode.preferred) ?? modes[0];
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
  const waiting = !!display.pending;
  const busy = waiting || save.isPending;
  const apply = (changes: Change[]) =>
    save.mutate({
      path: 'display',
      method: 'PUT',
      body: { outputs: changes },
      own: { 409: 'seat.display.waiting' },
    });
  const internal = outputs.some((each) => each.internal);
  return (
    <>
      {display.pending && <Keep expiresAt={display.pending.expires_at} />}
      <Problem message={save.message} />
      {outputs.map((output) => (
        <Screen
          key={output.name}
          output={output}
          outputs={outputs}
          busy={busy}
          apply={(edited) => apply(arranged(outputs, edited))}
        />
      ))}
      {internal && (
        <Headed heading={t('seat.display.rotation')}>
          <Check
            label={t('seat.display.autoRotate')}
            checked={display.auto_rotate === 'auto'}
            disabled={save.isPending}
            onChange={(on) =>
              save.mutate({
                path: 'display',
                method: 'PUT',
                body: { auto_rotate: on ? 'auto' : 'off' },
              })
            }
          />
        </Headed>
      )}
    </>
  );
}

function Screen({
  output,
  outputs,
  busy,
  apply,
}: {
  output: Output;
  outputs: Output[];
  busy: boolean;
  apply: (edited: Change) => void;
}) {
  const { t, formatNumber } = useI18n();
  const modes = output.modes ?? [];
  const others = outputs.filter((each) => each.name !== output.name && each.enabled);
  const anchor = others[0];
  const name =
    output.description || [output.make, output.model].filter(Boolean).join(' ') || output.name;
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
        disabled={busy || (output.enabled && others.length === 0)}
        onChange={turnOn}
      />
      {output.enabled && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Choice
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
          <Choice
            label={t('seat.display.refresh')}
            value={output.refresh}
            options={rates.map((mode) => [mode.refresh, hz(mode.refresh)] as const)}
            disabled={busy}
            onChange={(refresh) => apply(change(output, { refresh }))}
          />
          <Choice
            label={t('seat.display.scale')}
            value={output.scale}
            options={scales.map((scale) => [scale, `${formatNumber(scale * 100)} %`] as const)}
            disabled={busy}
            onChange={(scale) => apply(change(output, { scale }))}
          />
          <Choice
            label={t('seat.display.rotate')}
            value={output.rotation}
            options={ROTATIONS.map((rotation) => [rotation, `${rotation}°`] as const)}
            disabled={busy}
            onChange={(rotation) => apply(change(output, { rotation }))}
          />
          {anchor && (
            <Choice
              label={t('seat.display.place').replace('{screen}', anchor.description || anchor.name)}
              value={placeOf(output, anchor)}
              options={PLACES.map((place) => [place, t(`seat.display.place.${place}`)] as const)}
              disabled={busy}
              onChange={(place) => apply(placed(change(output), anchor, place))}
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
      <button
        type="button"
        className={primaryButton}
        disabled={keep.isPending}
        onClick={() => keep.mutate({ path: 'display/confirm', body: {} })}
      >
        {t('seat.display.keep')}
      </button>
      <Problem message={keep.message} />
    </div>
  );
}
