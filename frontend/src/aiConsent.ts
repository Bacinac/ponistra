import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { deleteJson, getJson } from './api';

/** Whether the document's editors run its AI actions without being asked each time, and
 * withdrawing that. */
export function useConsent(document: string, enabled: boolean) {
  const queryClient = useQueryClient();
  const key = ['ai-consent', document];
  const consent = useQuery({
    queryKey: key,
    queryFn: () => getJson<{ consent: { given_at: string } | null }>(`/api/nodes/${document}/ai`),
    enabled,
  });
  const withdraw = useMutation({
    mutationFn: () => deleteJson(`/api/nodes/${document}/ai`),
    onSuccess: () => queryClient.setQueryData(key, { consent: null }),
  });
  return { given: consent.data?.consent ?? null, withdraw };
}
