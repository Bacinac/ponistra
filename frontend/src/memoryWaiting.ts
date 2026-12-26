import { useQuery } from '@tanstack/react-query';
import { getJson } from './api';

const WAITING = ['memory', 'waiting'];

/** How many proposals wait, beside the Memory tab of the page of code. */
export function useMemoryWaiting(): number {
  const query = useQuery({
    queryKey: WAITING,
    queryFn: () => getJson<{ count: number }>('/api/memory/waiting'),
    retry: false,
  });
  return query.data?.count ?? 0;
}
