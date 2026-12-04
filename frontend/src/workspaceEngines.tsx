import { LogIn } from 'lucide-react';
import { useId, useState } from 'react';
import { isMessageKey, useI18n } from './i18n';
import type { MessageKey } from './i18n/hr';
import { button, smallField } from './styles';
import { codeText } from './tree';
import { HEADING, Limits, type Usage } from './workspaceLimits';

/** An engine a chat may run on, as the workspace last found it (SA4). */
export interface Engine {
  name: string;
  title: string;
  vendor: string;
  signsIn: boolean;
  installed: boolean;
  /** Null until the workspace has asked it. */
  signedIn: boolean | null;
  plan: string | null;
  usage: Usage | null;
  /** A sign-in under way: the address to open once the engine said it, and whether the address
      the browser brought back is being taken. */
  signing: { url: string | null; finishing: boolean } | null;
  refused: string | null;
}

export const STANDARD = 'claude';

/** Why the workspace refused an engine's chat or sign-in, in the owner's words. */
export function refusedText(code: string, t: (key: MessageKey) => string): string {
  const key = `workspace.refused.${code}`;
  return isMessageKey(key) ? t(key) : codeText(code, t);
}

type Asked = (name: string, address?: string) => Promise<{ state: string; error: string | null }>;

/** An engine's account beside the plan's limits: its limits once signed in, its sign-in till then. */
export function EngineAccount({
  engine,
  onSignIn,
  onMeasure,
  measuring,
}: {
  engine: Engine;
  onSignIn: Asked;
  onMeasure?: () => void;
  measuring?: boolean;
}) {
  const { t } = useI18n();
  const heading = useId();
  const [address, setAddress] = useState('');
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  if (engine.signedIn && engine.usage)
    return (
      <Limits
        usage={engine.usage}
        heading={engine.vendor}
        onMeasure={onMeasure}
        measuring={measuring}
      />
    );
  const ask = (given?: string) => {
    setPending(true);
    setFailed(null);
    onSignIn(engine.name, given)
      .then(
        (command) => {
          if (command.state === 'failed') setFailed(command.error ?? 'unexpected');
        },
        () => setFailed('unexpected'),
      )
      .finally(() => setPending(false));
  };
  const busy = pending || Boolean(engine.signing?.finishing);
  const refused = failed ?? engine.refused;
  return (
    <section aria-labelledby={heading} className="flex flex-col gap-1.5 text-xs">
      <h3 id={heading} className={HEADING}>
        {engine.vendor}
      </h3>
      {engine.signedIn ? (
        <p className="text-muted">
          {engine.title}
          {engine.plan && ` · ${engine.plan}`}
        </p>
      ) : engine.signing?.url ? (
        <form
          className="flex flex-col gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            if (address.trim()) ask(address.trim());
          }}
        >
          <a
            href={engine.signing.url}
            target="_blank"
            rel="noreferrer"
            className="text-link underline"
          >
            {t('workspace.engines.open')}
          </a>
          <div className="flex gap-1.5">
            <input
              aria-label={t('workspace.engines.address')}
              placeholder={t('workspace.engines.address')}
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              disabled={busy}
              className={`${smallField} min-w-0 flex-1`}
            />
            <button
              type="submit"
              disabled={busy || !address.trim()}
              aria-busy={busy}
              className={button}
            >
              {t('workspace.engines.finish')}
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => ask()}
          disabled={busy || Boolean(engine.signing) || !engine.signsIn}
          aria-busy={busy || Boolean(engine.signing)}
          className={`${button} self-start`}
        >
          <LogIn size={14} aria-hidden />
          {t('workspace.engines.signIn')}
        </button>
      )}
      {refused && <p className="text-danger">{refusedText(refused, t)}</p>}
    </section>
  );
}
