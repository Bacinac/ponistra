import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Usb } from 'lucide-react';
import { useNavigate } from 'react-router';
import { postJson } from './api';
import { SEATS, seatKey } from './filesSeats';
import { useI18n } from './i18n';
import { filesHref } from './locationsData';
import { errorMessage } from './tree';
import { Button } from './controls';

export function Eject({ computer, place }: { computer: string; place: string }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const eject = useMutation({
    mutationFn: () => postJson(`/api/seats/${computer}/${place}/eject`, {}),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: SEATS });
      void navigate(filesHref(seatKey(computer, 'home')));
    },
  });
  return (
    <div className="flex flex-wrap items-center gap-2 pb-2">
      <Button disabled={eject.isPending} onClick={() => eject.mutate()}>
        <Usb size={16} aria-hidden />
        {t('files.eject')}
      </Button>
      {eject.error && <p className="text-sm text-danger">{errorMessage(eject.error, t)}</p>}
    </div>
  );
}
