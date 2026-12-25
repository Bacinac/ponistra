import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { getJson, postJson, putJson } from './api';
import { Cancel, Labelled, Modal } from './dialogs';
import { Headed } from './headed';
import { useI18n } from './i18n';
import { errorMessage } from './tree';
import { Button, Check, Input, Status } from './controls';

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
              <Button disabled={trial.isPending} onClick={() => trial.mutate()}>
                {t('alarms.telegram.test')}
              </Button>
            )}
            <Button onClick={() => setEditing(true)}>
              {t(found.hint ? 'health.offsite.change' : 'health.offsite.set')}
            </Button>
          </div>
        )
      }
    >
      <Failure error={setting.error ?? trial.error} />
      {found && (
        <p className="flex items-center gap-2 text-sm">
          <Status
            state={found.on ? 'ok' : 'off'}
            label={t(found.on ? 'alarms.on' : 'alarms.off')}
          />
          {found.on && found.chat}
          {found.on && found.lost && <Status state="critical" label={t('alarms.telegram.lost')} />}
          {found.on && (trial.data?.error || (found.error && !trial.data)) && (
            <Status
              state="critical"
              label={`${t('alarms.telegram.unsent')} ${trial.data?.error || found.error}`}
            />
          )}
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
        <Check
          checked={on}
          onChange={(checked) => setOn(checked)}
          label={t('alarms.telegram.send')}
        />
        {on && (
          <>
            <Labelled label={t('alarms.telegram.token')}>
              {(id) => (
                <Input
                  id={id}
                  type="password"
                  required={!kept}
                  maxLength={128}
                  autoComplete="new-password"
                  spellCheck={false}
                  value={token}
                  placeholder={kept ? `…${setting.hint}` : undefined}
                  onChange={(event) => setToken(event.target.value)}
                />
              )}
            </Labelled>
            <Labelled label={t('alarms.telegram.chat')}>
              {(id) => (
                <Input
                  id={id}
                  required
                  maxLength={33}
                  spellCheck={false}
                  value={chat}
                  onChange={(event) => setChat(event.target.value)}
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
      <Button type="submit" disabled={disabled} tone="primary">
        {t('alarms.save')}
      </Button>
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
          <Button onClick={() => setEditing(true)}>
            {t(found.url ? 'health.offsite.change' : 'health.offsite.set')}
          </Button>
        )
      }
    >
      <Failure error={setting.error} />
      {found && (
        <p className="flex items-center gap-2 text-sm">
          {found.url && found.error ? (
            <Status state="critical" label={`${t('alarms.monitor.failed')} ${found.error}`} />
          ) : (
            <Status
              state={!found.url ? 'off' : found.called_at ? 'ok' : 'busy'}
              label={t(
                !found.url
                  ? 'alarms.off'
                  : found.called_at
                    ? 'alarms.monitor.called'
                    : 'alarms.monitor.waiting',
              )}
            />
          )}
          {found.url && found.called_at && formatDate(found.called_at)}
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
            <Input
              id={id}
              type="url"
              spellCheck={false}
              placeholder="https://"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
            />
          )}
        </Labelled>
        <Failure error={save.error} />
        <Buttons disabled={save.isPending || url.trim() === setting.url} />
      </form>
    </Modal>
  );
}
