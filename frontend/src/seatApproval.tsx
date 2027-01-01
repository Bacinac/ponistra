import { useMutation, useQuery } from '@tanstack/react-query';
import { getJson } from './api';
import { Button } from './controls';
import { Loading, Lobby } from './frame';
import { useI18n } from './i18n';
import { approveSeat, passkeyMessage, passkeysWork } from './webauthn';

export function SeatApprovalPage({ reference }: { reference: string }) {
  const { t } = useI18n();
  const path = `/api/computers/seat/approve/${reference}`;
  const asked = useQuery({
    queryKey: ['seatApproval', reference],
    queryFn: () => getJson<{ computer: string }>(path),
    retry: false,
    refetchOnWindowFocus: false,
  });
  const approve = useMutation({ mutationFn: () => approveSeat(path) });
  const error = asked.error ?? approve.error;
  return (
    <Lobby>
      <section className="flex w-full max-w-md flex-col gap-4 rounded-xl bg-raised p-6">
        <h1 className="text-lg font-semibold">
          {asked.data
            ? t('identity.signingIn').replace('{application}', asked.data.computer)
            : t('machine.signIn.ponistra')}
        </h1>
        {asked.isPending && <Loading />}
        {approve.isSuccess ? (
          <p role="status">{t('seat.approved')}</p>
        ) : (
          <>
            {asked.data &&
              (passkeysWork ? (
                <Button
                  tone="primary"
                  disabled={approve.isPending}
                  onClick={() => approve.mutate()}
                >
                  {t('auth.passkey')}
                </Button>
              ) : (
                <p role="alert">{t('passkeys.unsupported')}</p>
              ))}
            {error && (
              <p role="alert" className="text-danger">
                {passkeyMessage(error, t)}
              </p>
            )}
          </>
        )}
      </section>
    </Lobby>
  );
}
