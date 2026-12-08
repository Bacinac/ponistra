import { QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type ReactNode } from 'react';
import { useSession } from '../auth';
import { useI18n } from '../i18n';
import { MachineAccount, MachineContext, newMachineQueryClient } from '../machines/api';
import { AppClientProvider, computerApi } from './data';

/** Below it the machine's own hooks reach the computer, its answers kept in a client of its own. */
export function MachineScope({ id, children }: { id: string; children: ReactNode }) {
  const { t } = useI18n();
  const app = useQueryClient();
  const [client] = useState(newMachineQueryClient);
  const api = useMemo(() => computerApi(id, t), [id, t]);
  const account = useSession().data?.user?.email.toLowerCase() ?? '';
  return (
    <QueryClientProvider client={client}>
      <AppClientProvider value={app}>
        <MachineContext value={api}>
          <MachineAccount value={account}>{children}</MachineAccount>
        </MachineContext>
      </AppClientProvider>
    </QueryClientProvider>
  );
}
