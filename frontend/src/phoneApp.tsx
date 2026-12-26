import { Download, Smartphone } from 'lucide-react';
import shelved from 'virtual:android';
import { formatSize } from './explorer';
import { Lobby } from './frame';
import { useI18n } from './i18n';
import { connectLink, onAndroid } from './phoneConnect';
import { button, primaryButton } from './styles';

/** On the phone itself: the app to install, then the link that opens it with the code. */
export function Steps({ code }: { code: string }) {
  const { t, formatAmount } = useI18n();
  if (!shelved) return null;
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p>{t('phoneApp.steps')}</p>
      <div className="flex flex-wrap gap-2">
        <a href="/android/ponistra.apk" download="ponistra.apk" className={button}>
          <Download size={16} aria-hidden />
          {`${t('phoneApp.download')} (${shelved.versionName}, ${formatSize(shelved.bytes, formatAmount)})`}
        </a>
        <a href={connectLink(code)} className={primaryButton}>
          <Smartphone size={16} aria-hidden />
          {t('phoneApp.open')}
        </a>
      </div>
    </div>
  );
}

/** The page a scanned pairing code opens on the phone, before any sign-in: the code is all the
    app needs. */
export function ConnectPage() {
  const { t } = useI18n();
  const code = decodeURIComponent(location.hash.slice(1));
  return (
    <Lobby>
      <section className="flex w-full max-w-md flex-col gap-3">
        <h2 className="text-lg font-semibold">{t('phoneApp.title')}</h2>
        {!onAndroid ? (
          <p className="text-sm">{t('phoneApp.androidOnly')}</p>
        ) : code ? (
          <Steps code={code} />
        ) : (
          <p className="text-sm">{t('phoneApp.noCode')}</p>
        )}
      </section>
    </Lobby>
  );
}
