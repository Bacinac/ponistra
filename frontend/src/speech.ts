import { useQuery } from '@tanstack/react-query';
import { getJson } from './api';

export const SPEECH = ['speech'];

/** Whether the installation writes speech, and whether the user agreed to theirs going out. */
export function useSpeech() {
  return useQuery({
    queryKey: SPEECH,
    queryFn: () =>
      getJson<{ enabled: boolean; understands: boolean; given_at: string | null }>(
        '/api/speech/consent',
      ),
  });
}
