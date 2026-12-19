import { Check, LogIn, Monitor, Folder, Settings, UserRound, UsersRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Radio } from '../controls';
import { useI18n } from '../i18n';
import { Problem } from '../machines/parts';
import { Page, Unread, useSetting, useAction } from './rows';

const papers = ['bacina', 'coast'] as const;
type Paper = (typeof papers)[number];
type Appearance = Record<'sign_in' | 'desktop', Paper>;

export const useAppearance = () => useSetting<Appearance>('appearance', false);

export function Wallpaper({ paper }: { paper: Paper }) {
  const { t } = useI18n();
  const [failed, setFailed] = useState<Paper>();
  return failed === paper ? (
    <span role="alert">{t('seat.appearance.error')}</span>
  ) : (
    <img
      alt=""
      className="absolute inset-0 size-full object-cover"
      draggable={false}
      src={`/wallpapers/${paper}.png`}
      onError={() => setFailed(paper)}
    />
  );
}

export function Clock() {
  const { language } = useI18n();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: number;
    function tick() {
      const current = new Date();
      setNow(current);
      timer = window.setTimeout(tick, 60000 - (current.getTime() % 60000));
    }
    tick();
    return () => window.clearTimeout(timer);
  }, []);
  const locale = language === 'hr' ? 'hr-HR' : 'en-GB';
  return (
    <time dateTime={now.toISOString()} className="seat-time">
      <span>
        {now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}
      </span>
      <span>
        {now.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}
      </span>
    </time>
  );
}

export function AppearancePage() {
  const { t } = useI18n();
  const { data, error } = useAppearance();
  const change = useAction(['seat', 'appearance']);
  return (
    <Page title={t('seat.page.appearance')}>
      {!data ? (
        <Unread error={error} />
      ) : (
        <div className="grid min-w-0 gap-8 min-[60rem]:grid-cols-2 min-[60rem]:gap-0 min-[60rem]:divide-x min-[60rem]:divide-line">
          {(['sign_in', 'desktop'] as const).map((screen) => {
            const login = screen === 'sign_in';
            const Icon = login ? LogIn : Monitor;
            const name = t(login ? 'seat.appearance.signIn' : 'seat.appearance.desktop');
            return (
              <fieldset
                key={screen}
                className="min-w-0 min-[60rem]:first:pr-7 min-[60rem]:last:pl-7"
              >
                <legend className="mb-4 flex items-center gap-3 text-lg font-semibold">
                  <Icon size={20} aria-hidden />
                  {name}
                </legend>
                <div
                  className="seat-preview relative aspect-[43/18] overflow-hidden rounded-xl border border-line shadow-md"
                  aria-hidden
                >
                  <Wallpaper paper={data[screen]} />
                  {login ? (
                    <div className="seat-preview-signin">
                      <Clock />
                      <div>
                        <UserRound />
                        <UsersRound />
                      </div>
                    </div>
                  ) : (
                    <div className="seat-preview-bar">
                      <Folder />
                      <Monitor />
                      <Settings />
                    </div>
                  )}
                </div>
                <div className="mt-7 mb-3 text-sm font-semibold">
                  {t('seat.appearance.wallpaper')}
                </div>
                <div className="grid grid-cols-2 gap-4">
                  {papers.map((paper) => (
                    <Radio
                      key={paper}
                      className="seat-paper"
                      name={screen}
                      aria-disabled={change.isPending}
                      checked={data[screen] === paper}
                      onChange={(checked) => {
                        if (checked && !change.isPending)
                          change.mutate({
                            path: 'appearance',
                            method: 'PUT',
                            body: { [screen]: paper },
                          });
                      }}
                      label={
                        <>
                          <span className="relative block aspect-[43/18] overflow-hidden rounded-lg border border-line">
                            <Wallpaper paper={paper} />
                            {data[screen] === paper && (
                              <Check
                                size={22}
                                aria-hidden
                                className="absolute top-2 right-2 rounded-full border-2 border-on-accent bg-accent p-0.5 text-on-accent"
                              />
                            )}
                          </span>
                          {t(
                            paper === 'bacina' ? 'seat.appearance.bacina' : 'seat.appearance.coast',
                          )}
                        </>
                      }
                    />
                  ))}
                </div>
              </fieldset>
            );
          })}
        </div>
      )}
      <Problem message={change.message || (data && error ? t('seat.appearance.error') : null)} />
    </Page>
  );
}
