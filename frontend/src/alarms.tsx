import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { getJson, postJson, putJson } from './api';
import { Cancel, Labelled, Modal } from './dialogs';
import { Headed } from './headed';
import { useI18n } from './i18n';
import { button, field, primaryButton } from './styles';
import { errorMessage } from './tree';

interface Telegram {
  on: boolean;
  /** The end of the bot's token, empty before one is kept; the token itself is never read back. */
  hint: string;
  chat: string;
  lost: boolean;
  /** Why Telegram did not take the last message, empty once it did. */
  error: string;
}

interface Monitor {
  url: string;
  called_at: string | null;
  error: string;
}

const TELEGRAM = ['health', 'telegram'];
const MONITOR = ['health', 'monitor'];

function Failure({ error }: { error: Error | null }) {
  const { t } = useI18n();
  return (
    error && (
      <p role="alert" className="text-sm text-danger">
        {errorMessage(error, t)}
      </p>
    )
  );
}

/** Where critical faults go besides the browsers (AL1): a Telegram chat. */
export function TelegramSection() {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const setting = useQuery({
    queryKey: TELEGRAM,
    queryFn: () => getJson<Telegram>('/api/push/telegram'),
  });
  const trial = useMutation({
    mutationFn: () => postJson<{ error: string }>('/api/push/telegram/test'),
  });
  const found = setting.data;
  return (
    <Headed
      heading={t('alarms.telegram')}
      action={
        found && (
          <div className="flex gap-2">
            {found.on && (
              <button
                type="button"
                className={button}
                disabled={trial.isPending}
                onClick={() => trial.mutate()}
              >
                {t('alarms.telegram.test')}
              </button>
            )}
            <button type="button" className={button} onClick={() => setEditing(true)}>
              {t(found.hint ? 'health.offsite.change' : 'health.offsite.set')}
            </button>
          </div>
        )
      }
    >
      <Failure error={setting.error ?? trial.error} />
      {found && (
        <p className="text-sm">
          {found.on ? `${t('alarms.on')} · ${found.chat}` : t('alarms.off')}
        </p>
      )}
      {found?.on && found.lost && (
        <p className="text-sm text-danger">{t('alarms.telegram.lost')}</p>
      )}
      {found?.on && (trial.data?.error || (found.error && !trial.data)) && (
        <p role="alert" className="text-sm text-danger">
          {t('alarms.telegram.unsent')} {trial.data?.error || found.error}
        </p>
      )}
      {trial.data?.error === '' && (
        <p role="status" className="text-sm">
          {t('alarms.telegram.sent')}
        </p>
      )}
      {editing && found && (
        <TelegramForm
          setting={found}
          onClose={() => {
            setEditing(false);
            trial.reset();
          }}
        />
      )}
    </Headed>
  );
}

function TelegramForm({ setting, onClose }: { setting: Telegram; onClose: () => void }) {
  const { t, language } = useI18n();
  const client = useQueryClient();
  const [on, setOn] = useState(setting.on || !setting.hint);
  const [token, setToken] = useState('');
  const [chat, setChat] = useState(setting.chat);
  const kept = setting.hint !== '' && !setting.lost;
  const save = useMutation({
    mutationFn: () =>
      putJson<Telegram>('/api/push/telegram', {
        on,
        token: token.trim() || undefined,
        chat: chat.trim(),
        language,
      }),
    onSuccess: (changed) => {
      client.setQueryData(TELEGRAM, changed);
      // What each server may watch follows it.
      void client.invalidateQueries({ queryKey: ['computers'] });
      onClose();
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };
  return (
    <Modal heading={t('alarms.telegram')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={on} onChange={(event) => setOn(event.target.checked)} />
          {t('alarms.telegram.send')}
        </label>
        {on && (
          <>
            <Labelled label={t('alarms.telegram.token')}>
              {(id) => (
                <input
                  id={id}
                  type="password"
                  required={!kept}
                  maxLength={128}
                  autoComplete="new-password"
                  spellCheck={false}
                  value={token}
                  placeholder={kept ? `…${setting.hint}` : undefined}
                  onChange={(event) => setToken(event.target.value)}
                  className={field}
                />
              )}
            </Labelled>
            <Labelled label={t('alarms.telegram.chat')}>
              {(id) => (
                <input
                  id={id}
                  required
                  maxLength={33}
                  spellCheck={false}
                  value={chat}
                  onChange={(event) => setChat(event.target.value)}
                  className={field}
                />
              )}
            </Labelled>
          </>
        )}
        <Failure error={save.error} />
        <Buttons
          disabled={
            save.isPending ||
            (on && !kept && !token.trim()) ||
            (on === setting.on && !token.trim() && chat.trim() === setting.chat)
          }
        />
      </form>
    </Modal>
  );
}

function Buttons({ disabled }: { disabled: boolean }) {
  const { t } = useI18n();
  return (
    <div className="flex justify-end gap-2">
      <Cancel />
      <button type="submit" disabled={disabled} className={primaryButton}>
        {t('alarms.save')}
      </button>
    </div>
  );
}

/** The outside monitor Ponistra calls while it watches, which tells of Ponistra's own end. */
export function MonitorSection() {
  const { t, formatDate } = useI18n();
  const [editing, setEditing] = useState(false);
  // The last call is the process's own and announces nothing, so the page asks each minute.
  const setting = useQuery({
    queryKey: MONITOR,
    queryFn: () => getJson<Monitor>('/api/health/monitor'),
    refetchInterval: 60_000,
  });
  const found = setting.data;
  return (
    <Headed
      heading={t('alarms.monitor')}
      action={
        found && (
          <button type="button" className={button} onClick={() => setEditing(true)}>
            {t(found.url ? 'health.offsite.change' : 'health.offsite.set')}
          </button>
        )
      }
    >
      <Failure error={setting.error} />
      {found && (
        <p className="text-sm">
          {!found.url
            ? t('alarms.off')
            : found.called_at
              ? `${t('alarms.monitor.called')} ${formatDate(found.called_at)}`
              : t('alarms.monitor.waiting')}
        </p>
      )}
      {found?.url && found.error && (
        <p role="alert" className="text-sm text-danger">
          {t('alarms.monitor.failed')} {found.error}
        </p>
      )}
      {editing && found && <MonitorForm setting={found} onClose={() => setEditing(false)} />}
    </Headed>
  );
}

function MonitorForm({ setting, onClose }: { setting: Monitor; onClose: () => void }) {
  const { t } = useI18n();
  const client = useQueryClient();
  const [url, setUrl] = useState(setting.url);
  const save = useMutation({
    mutationFn: () => putJson<Monitor>('/api/health/monitor', { url: url.trim() }),
    onSuccess: (changed) => {
      client.setQueryData(MONITOR, changed);
      onClose();
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };
  return (
    <Modal heading={t('alarms.monitor')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Labelled label={t('alarms.monitor.url')}>
          {(id) => (
            <input
              id={id}
              type="url"
              spellCheck={false}
              placeholder="https://hc-ping.com/…"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              className={field}
            />
          )}
        </Labelled>
        <Failure error={save.error} />
        <Buttons disabled={save.isPending || url.trim() === setting.url} />
      </form>
    </Modal>
  );
}
