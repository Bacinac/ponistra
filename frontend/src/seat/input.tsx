import { Keyboard, Mouse, Touchpad, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Check, Input, Slider } from '../controls';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { Problem } from '../machines/parts';
import { Page, Unread } from './rows';
import { useAction, useSetting, useSlider } from './seatData';
import type { InputSettings } from '../machines/contract';

const INPUT = ['seat', 'input'] as const;

function Range({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  save,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  save: (v: number) => Promise<void>;
}) {
  const { formatNumber } = useI18n();
  const slider = useSlider(value, save);
  const text = `${formatNumber(slider.value)} ${unit}`;
  return (
    <label className="flex flex-col gap-2 text-sm">
      <span className="flex items-center justify-between gap-2">
        {label}
        <span className="shrink-0 rounded-lg bg-selected px-2 py-1 text-xs font-medium text-accent tabular-nums">
          {text}
        </span>
      </span>
      <Slider
        {...slider}
        min={min}
        max={max}
        step={step}
        aria-label={label}
        aria-valuetext={text}
        className="w-full"
      />
    </label>
  );
}

function useInputs() {
  const state = useSetting<InputSettings>('input');
  const action = useAction(INPUT);
  const save = (body: Partial<Omit<InputSettings, 'has_touchpad'>>) =>
    action.mutateAsync({ path: 'input', method: 'PUT', body });
  return { state, action, save };
}

export function RepeatSettings() {
  const { t } = useI18n();
  const { state, action, save } = useInputs();
  const [key, setKey] = useState('');
  if (!state.data) return <Unread error={state.error} />;
  return (
    <InputPanel title={t('seat.input.repeat')} icon={Keyboard} badge={key}>
      <Range
        label={t('seat.input.delay')}
        value={state.data.repeat_delay}
        min={200}
        max={1500}
        step={50}
        unit="ms"
        save={(repeat_delay) => save({ repeat_delay })}
      />
      <Range
        label={t('seat.input.rate')}
        value={state.data.repeat_rate}
        min={1}
        max={60}
        unit={t('seat.input.perSecond')}
        save={(repeat_rate) => save({ repeat_rate })}
      />
      <Input
        aria-label={t('seat.input.try')}
        placeholder={t('seat.input.try')}
        autoComplete="off"
        spellCheck={false}
        onKeyDown={(e) => setKey(e.key === ' ' ? '␣' : e.key)}
        onKeyUp={() => setKey('')}
        onBlur={() => setKey('')}
      />
      <Problem message={action.message} />
    </InputPanel>
  );
}

function InputPanel({
  title,
  icon: Icon,
  badge,
  children,
}: {
  title: string;
  icon: LucideIcon;
  badge?: string;
  children: ReactNode;
}) {
  return (
    <div className="seat-input-panel">
      <div aria-hidden className="seat-device-art">
        {badge ? (
          <kbd className="max-w-full truncate rounded-xl border-b-4 border-line bg-raised px-3 py-2 text-lg font-semibold">
            {badge}
          </kbd>
        ) : (
          <Icon size={64} strokeWidth={1.35} />
        )}
      </div>
      <Headed heading={title}>{children}</Headed>
    </div>
  );
}

export function MousePage() {
  const { t } = useI18n();
  const { state, action, save } = useInputs();
  const input = state.data;
  function toggle(
    field: 'left_handed' | 'mouse_natural' | 'pad_natural' | 'tap' | 'pause_typing',
    label: string,
  ) {
    return (
      <Check
        label={label}
        checked={input?.[field] ?? false}
        disabled={action.isPending}
        onChange={(v) => action.mutate({ path: 'input', method: 'PUT', body: { [field]: v } })}
      />
    );
  }
  return (
    <Page title={t('seat.page.mouse')}>
      <Problem message={action.message} />
      {input ? (
        <>
          <InputPanel title={t('seat.input.mouse')} icon={Mouse}>
            <Range
              label={t('seat.input.mouseSpeed')}
              value={input.mouse_speed}
              min={0}
              max={100}
              unit="%"
              save={(mouse_speed) => save({ mouse_speed })}
            />
            {toggle('left_handed', t('seat.input.leftHanded'))}
            {toggle('mouse_natural', t('seat.input.natural'))}
          </InputPanel>
          {input.has_touchpad && (
            <InputPanel title={t('seat.input.pad')} icon={Touchpad}>
              <Range
                label={t('seat.input.padSpeed')}
                value={input.pad_speed}
                min={0}
                max={100}
                unit="%"
                save={(pad_speed) => save({ pad_speed })}
              />
              {toggle('tap', t('seat.input.tap'))}
              {toggle('pad_natural', t('seat.input.natural'))}
              {toggle('pause_typing', t('seat.input.pauseTyping'))}
            </InputPanel>
          )}
        </>
      ) : (
        <Unread error={state.error} />
      )}
    </Page>
  );
}
