import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Lock,
  Paperclip,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { LinkButton } from './controls';
import { formatSize } from './explorer';
import { useI18n } from './i18n';
import type { MessageKey } from './i18n/hr';
import type { Opened } from './mail';
import { HtmlBody } from './mailBody';
import { met, sealFailure, useMailKeys } from './mailKeys';
import { PlainBody } from './plain';
import { fromBase64 } from './vault/crypto';
import { saved } from './vault/download';
import { useVault, useVaultData } from './vault/state';
import { UnlockForm } from './vault/unlock';
import { OpenedFile, Signed, Status, useUnsealed } from './mailUnseal';

const STATUS_ICONS: Record<Status, LucideIcon> = {
  valid: ShieldCheck,
  changed: ShieldAlert,
  mismatch: ShieldAlert,
  expired: ShieldAlert,
  invalid: ShieldAlert,
  unknown: ShieldQuestion,
};

function SignedLine({ signed, onAccepted }: { signed: Signed; onAccepted: () => void }) {
  const { t } = useI18n();
  const accept = useMutation({
    mutationFn: () => met(...signed.key!),
    onSuccess: onAccepted,
  });
  const Icon = STATUS_ICONS[signed.status];
  const good = signed.status === 'valid';
  return (
    <p className={`flex flex-wrap items-center gap-1.5 ${good ? 'text-success' : 'text-danger'}`}>
      <Icon size={16} aria-hidden className="shrink-0" />
      {t(`mail.signed.${signed.status}`)}
      {signed.address && <span className="text-muted">{signed.address}</span>}
      {signed.status === 'changed' && signed.key && (
        <LinkButton inText disabled={accept.isPending} onClick={() => accept.mutate()}>
          {t('mail.signed.accept')}
        </LinkButton>
      )}
      {accept.isError && <span>{sealFailure(accept.error, t)}</span>}
    </p>
  );
}

function OpenedFiles({ files }: { files: OpenedFile[] }) {
  const { t, formatAmount } = useI18n();
  return (
    <ul aria-label={t('mail.files')} className="flex flex-wrap gap-2">
      {files.map((file) => {
        const data = fromBase64(file.data);
        return (
          <li
            key={file.part}
            className="flex max-w-full min-w-0 items-center gap-2 rounded-lg border border-line px-2 py-1 text-sm"
          >
            <Paperclip size={14} aria-hidden className="shrink-0 text-muted" />
            <LinkButton
              inText
              onClick={() => saved(new Blob([data], { type: file.type }), file.name)}
              className="truncate"
            >
              {file.name || t('mail.download')}
            </LinkButton>
            <span className="shrink-0 text-xs text-muted">
              {formatSize(data.length, formatAmount)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** The vault's unlocking in place, for mail that needs its keys. */
export function VaultLocked({ text = 'mail.sealed.locked' }: { text?: MessageKey }) {
  const { t } = useI18n();
  const { unlock } = useVault();
  const vault = useVaultData();
  if (vault.isPending) return null;
  if (!vault.data) {
    return (
      <p>
        {t('mail.sealed.noVault')}{' '}
        <Link to="/vault" className="text-accent underline">
          {t('vault.title')}
        </Link>
      </p>
    );
  }
  return (
    <div className="flex max-w-sm flex-col gap-2">
      <p>{t(text)}</p>
      <UnlockForm vault={vault.data} mode="password" onOpened={(unlocked) => unlock(unlocked)} />
    </div>
  );
}

/** A sealed message's body: who signed it, and what an encrypted one says once the vault's key
    opened it; the server's body (`children`) where only a signature seals it. */
export function SealedBody({
  message,
  title,
  children,
}: {
  message: Opened;
  title: string;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const { unlocked, keys, pending } = useMailKeys();
  const read = useUnsealed(message);
  const encrypted = message.sealed === 'encrypted';
  const shown = read.data?.shown;

  let body: ReactNode = children;
  if (encrypted) {
    if (!unlocked) body = <VaultLocked />;
    else if (pending || read.isPending)
      body = <p className="text-muted">{t('mail.sealed.opening')}</p>;
    else if (keys.length === 0)
      body = (
        <p>
          {t('mail.sealed.noKeys')}{' '}
          <Link to="/vault" className="text-accent underline">
            {t('vault.title')}
          </Link>
        </p>
      );
    else if (!shown) body = null;
  }
  if (shown) {
    body = (
      <>
        {shown.files.length > 0 && <OpenedFiles files={shown.files} />}
        {shown.html !== null ? (
          <HtmlBody title={title} html={shown.html} />
        ) : (
          <PlainBody text={shown.text ?? ''} />
        )}
      </>
    );
  }
  return (
    <>
      <div className="flex flex-col gap-1 text-sm">
        {encrypted && (
          <p className="flex items-center gap-1.5 text-muted">
            <Lock size={16} aria-hidden className="shrink-0" />
            {t('mail.sealed.encrypted')}
          </p>
        )}
        {read.data?.signed && (
          <SignedLine
            signed={read.data.signed}
            onAccepted={() =>
              void queryClient.invalidateQueries({
                queryKey: ['mail', 'message', message.id, 'unsealed'],
              })
            }
          />
        )}
        {read.isError && <p className="text-danger">{sealFailure(read.error, t)}</p>}
      </div>
      {body}
    </>
  );
}
