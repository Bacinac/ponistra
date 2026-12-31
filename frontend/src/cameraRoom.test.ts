import { expect, it, vi } from 'vitest';
import { type LocalVideoTrack, type Room } from 'livekit-client';
import { Shaping, UNCHOSEN } from './camera';
import { CameraRoom, effect } from './cameraRoom';

it('keeps processing local until consent and never sends an own background as a setting', () => {
  const choices = { ...UNCHOSEN, background: 'soft' as const, framing: true };
  expect(effect(choices, false)).toBe('local');
  expect(effect(choices, true)).toBe('soft-0-1');
  expect(effect({ ...choices, background: 'own' }, true)).toBe('local');
  expect(effect({ ...choices, light: true, background: 'paper' }, true)).toBe('paper-1-1');
});

it('withdraws the old camera before changing processing and publishes nothing on failure', async () => {
  const log: string[] = [];
  const shaping = new Shaping(UNCHOSEN, null, () => {});
  vi.spyOn(shaping, 'follow').mockImplementation(() => {});
  vi.spyOn(shaping, 'choose').mockImplementation((look) => {
    log.push(look.background);
  });
  const prepare = vi.spyOn(shaping, 'prepare').mockResolvedValue();
  const cameras = new CameraRoom(shaping);
  const track = {} as LocalVideoTrack;
  let published = false;
  const room = {
    localParticipant: {
      getTrackPublication: () => (published ? { track } : undefined),
      publishTrack: async (_: unknown, options: { name: string }) => {
        published = true;
        log.push(options.name);
      },
      unpublishTrack: async () => {
        published = false;
        log.push('stop');
      },
    },
  } as unknown as Room;
  Object.defineProperty(cameras, 'room', { value: room });
  const choices = { ...UNCHOSEN, background: 'strong' as const };
  await cameras.update(track, choices, null, true);
  await cameras.update(track, choices, null, true);
  expect(log).toEqual(['none', 'strong-0-0']);
  prepare.mockRejectedValueOnce(new Error('no local mask'));
  await expect(cameras.update(track, choices, null, false)).rejects.toThrow('no local mask');
  expect(published).toBe(false);
  expect(log).toEqual(['none', 'strong-0-0', 'stop', 'strong']);
  await cameras.update(track, choices, null, false);
  expect(log.slice(-2)).toEqual(['strong', 'local']);
});
