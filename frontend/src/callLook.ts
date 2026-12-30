import { ApiError, getFreshJson, deleteJson, patchJson, putBytes } from './api';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { type Session, SESSION_KEY, useSession } from './auth';
import { type CallChoices, UNCHOSEN } from './camera';

const GUEST_KEY = 'ponistra.call';
const DEVICES_KEY = 'ponistra.devices';

function read<T>(key: string, fallback: T): T {
  try {
    return { ...fallback, ...JSON.parse(localStorage.getItem(key) ?? '{}') };
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // A browser that keeps nothing asks again next time.
  }
}

const BACKDROP = '/api/auth/backdrop';

// What the browser sends of a picture of the user's own: enough for a call's picture.
const BACKDROP_SIZE = { width: 1920, height: 1080 };

/** The picture drawn no larger than a call shows it, as JPEG. */
async function smaller(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new ApiError(BACKDROP, 415, 'not_a_photo');
  });
  const scale = Math.min(
    1,
    BACKDROP_SIZE.width / bitmap.width,
    BACKDROP_SIZE.height / bitmap.height,
  );
  const canvas = new OffscreenCanvas(
    Math.round(bitmap.width * scale),
    Math.round(bitmap.height * scale),
  );
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.86 });
}

export type Kind = 'audioinput' | 'videoinput' | 'audiooutput';

/** The camera, microphone and speaker this device last used, kept by the device alone: another
    device has others. */
export function keptDevice(kind: Kind): { ideal: string } | undefined {
  const device = read<Partial<Record<Kind, string>>>(DEVICES_KEY, {})[kind];
  return device ? { ideal: device } : undefined;
}

export function keepDevice(kind: Kind, device: string) {
  write(DEVICES_KEY, { ...read(DEVICES_KEY, {}), [kind]: device });
}

export interface Look {
  choices: CallChoices;
  gpu?: string;
  server?: string;
  processOn?: (device?: string) => void;
  /** The address of the user's own picture behind them, where they have one. */
  own: string | null;
  /** Whether a picture of one's own can be kept: a guest has no account to keep it. */
  ownable: boolean;
  choose: (given: Partial<CallChoices>) => void;
  keepOwn: (file: File | null) => Promise<void>;
}

/** What a call does with the camera and the microphone: the account keeps it for every device, a
    guest's browser for the guest. */
export function useLook(guest: boolean): Look {
  const queryClient = useQueryClient();
  const user = useSession().data?.user;
  const [guests, setGuests] = useState(() => read(GUEST_KEY, UNCHOSEN));
  const [gpu, setGpu] = useState<string>();
  const [server, processOn] = useState<string>();
  const member = !guest && !!user;
  useEffect(() => {
    if (member)
      void getFreshJson<{ gpu: string | null }>('/api/meetings/camera')
        .then((result) => setGpu(result.gpu ?? undefined))
        .catch(() => setGpu(undefined));
  }, [member]);
  if (guest || !user)
    return {
      choices: guests,
      own: null,
      ownable: false,
      choose: (given) => {
        const next = { ...guests, ...given };
        setGuests(next);
        write(GUEST_KEY, next);
      },
      keepOwn: async () => {},
    };
  const choices = { ...UNCHOSEN, ...user.call };
  const kept = (session: Session) => queryClient.setQueryData(SESSION_KEY, session);
  // The account keeps the choices whole; a refused one leaves them as they were, which the
  // session shows again.
  const choose = (given: Partial<CallChoices>) => {
    const call = { ...user.call, ...given };
    queryClient.setQueryData<Session>(SESSION_KEY, (session) =>
      session?.user ? { ...session, user: { ...session.user, call } } : session,
    );
    void patchJson<Session>('/api/auth/preferences', { call }).then(kept, () =>
      queryClient.invalidateQueries({ queryKey: SESSION_KEY }),
    );
  };
  return {
    choices,
    gpu,
    server,
    processOn,
    own: user.backdrop ? `${BACKDROP}?v=${user.backdrop.slice(0, 12)}` : null,
    ownable: true,
    choose,
    keepOwn: async (file) => {
      if (!file) {
        await deleteJson(BACKDROP);
        await queryClient.invalidateQueries({ queryKey: SESSION_KEY });
        return;
      }
      kept(await putBytes<Session>(BACKDROP, await smaller(file)));
      choose({ background: 'own' });
    },
  };
}
