import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { deleteJson, getJson, patchJson } from './api';
import { ConfirmDialog, NameDialog } from './dialogs';
import { useI18n } from './i18n';
import { Headed, inline, inlineField } from './headed';
import { ActionsMenu, MenuItem, MenuSeparator } from './menu';
import { errorMessage } from './tree';
import { Button, Input } from './controls';
import { makePasskey, passkeyMessage, PASSKEYS, passkeysWork, type Passkey } from './webauthn';

const cell = 'px-2 py-2';

/** The user's passkeys, a page of the settings. */
export function Passkeys() {
  const { t, formatDate } = useI18n();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<{ type: 'rename' | 'delete'; passkey: Passkey } | null>(
    null,
  );
  const kept = useQuery({
    queryKey: PASSKEYS,
    queryFn: () => getJson<{ passkeys: Passkey[]; last_needed: boolean }>('/api/passkeys'),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: PASSKEYS });
  const close = () => setDialog(null);
  const add = useMutation({
    mutationFn: () => makePasskey(name),
    onSuccess: () => {
      setName('');
      setOpen(false);
      void refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (passkey: Passkey) => deleteJson(`/api/passkeys/${passkey.id}`),
    onSuccess: () => {
      close();
      void refresh();
    },
  });
  const failure = kept.error ?? remove.error;

  function submit(event: FormEvent) {
    event.preventDefault();
    add.mutate();
  }

  return (
    <Headed
      heading={t('passkeys.title')}
      action={
        passkeysWork &&
        !open && (
          <Button
            onClick={() => {
              add.reset();
              setOpen(true);
            }}
          >
            {t('passkeys.add')}
          </Button>
        )
      }
    >
      {!passkeysWork && <p className="text-sm text-danger">{t('passkeys.unsupported')}</p>}
      {failure && <p className="text-sm text-danger">{errorMessage(failure, t)}</p>}
      {kept.data?.passkeys.length === 0 && <p className="text-sm">{t('passkeys.none')}</p>}
      {!!kept.data?.passkeys.length && (
        <table className="w-full border-collapse">
          <thead className="text-left text-sm text-muted">
            <tr className="border-b border-line">
              <th className="w-full px-2 py-2 font-normal">{t('tree.name')}</th>
              <th className="hidden px-2 py-2 font-normal sm:table-cell">
                {t('passkeys.created')}
              </th>
              <th className="px-2 py-2 font-normal whitespace-nowrap">{t('users.lastLogin')}</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {kept.data.passkeys.map((passkey) => (
              <tr key={passkey.id} className="border-b border-line">
                <td className={`${cell} max-w-0`}>
                  <p className="truncate">{passkey.name}</p>
                </td>
                <td className={`${cell} hidden text-sm whitespace-nowrap text-muted sm:table-cell`}>
                  {formatDate(passkey.created_at)}
                </td>
                <td className={`${cell} text-sm whitespace-nowrap text-muted`}>
                  {passkey.used_at ? formatDate(passkey.used_at) : t('users.never')}
                </td>
                <td className="pr-2">
                  <ActionsMenu>
                    <MenuItem
                      icon={Pencil}
                      label={t('tree.rename')}
                      onSelect={() => setDialog({ type: 'rename', passkey })}
                    />
                    <MenuSeparator />
                    <MenuItem
                      icon={Trash2}
                      label={t('passkeys.delete')}
                      disabled={kept.data.passkeys.length === 1 && kept.data.last_needed}
                      onSelect={() => setDialog({ type: 'delete', passkey })}
                    />
                  </ActionsMenu>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {open && (
        <form onSubmit={submit} className={inline}>
          <label className={inlineField}>
            {t('passkeys.newName')}
            <Input
              required
              autoFocus
              maxLength={150}
              value={name}
              onChange={(event) => setName(event.target.value)}
              density="compact"
            />
          </label>
          <Button
            onClick={() => {
              setOpen(false);
              setName('');
              add.reset();
            }}
          >
            {t('tree.cancel')}
          </Button>
          <Button type="submit" disabled={add.isPending} tone="primary">
            {t(add.isPending ? 'passkeys.adding' : 'passkeys.make')}
          </Button>
        </form>
      )}
      {add.isError && <p className="text-sm text-danger">{passkeyMessage(add.error, t)}</p>}
      {dialog?.type === 'rename' && (
        <NameDialog
          heading={t('tree.rename')}
          submitLabel={t('tree.save')}
          held={dialog.passkey.name}
          onSubmit={(renamed) => patchJson(`/api/passkeys/${dialog.passkey.id}`, { name: renamed })}
          onDone={() => {
            void refresh();
            close();
          }}
          onClose={close}
        />
      )}
      {dialog?.type === 'delete' && (
        <ConfirmDialog
          heading={t('passkeys.deleteTitle')}
          confirmLabel={t('passkeys.delete')}
          onConfirm={() => remove.mutate(dialog.passkey)}
          onClose={close}
        >
          <strong>{dialog.passkey.name}</strong> {t('passkeys.deleteWarning')}
        </ConfirmDialog>
      )}
    </Headed>
  );
}
