import { Room, RoomEvent, Track, type LocalVideoTrack } from 'livekit-client';
import { type CallChoices, Shaping } from './camera';
import { CAMERA } from './videoQuality';

export function effect(choices: CallChoices, allowed: boolean) {
  const { background, light, framing } = choices;
  if (!allowed || background === 'own' || (background === 'none' && !light && !framing))
    return 'local';
  return [background, Number(light), Number(framing)].join('-');
}

/** Publish-only. Only the installation's processor may receive these tracks. */
export class CameraRoom {
  readonly room = new Room({
    videoCaptureDefaults: { resolution: CAMERA },
    publishDefaults: { videoCodec: 'h264', simulcast: false },
  });
  private pending = Promise.resolve();
  private closed = false;
  private generation = 0;
  private applied?: string;
  track?: LocalVideoTrack;

  constructor(private shaping: Shaping) {}

  async connect(main: Room, url: string, token: string) {
    main.once(RoomEvent.Disconnected, () => {
      this.closed = true;
      this.track?.stop();
      void this.room.disconnect();
    });
    this.room.once(RoomEvent.Disconnected, () => {
      if (!this.closed) void main.disconnect();
    });
    await this.room.connect(url, token, { autoSubscribe: false });
    if (this.closed) await this.room.disconnect();
  }

  update(
    track: LocalVideoTrack | undefined,
    choices: CallChoices,
    own: string | null,
    allowed: boolean,
    retry = false,
  ) {
    const generation = ++this.generation;
    const previous = this.track;
    this.track = track;
    const name = effect(choices, allowed);
    const key = JSON.stringify([name, choices.background, choices.framing, choices.light, own]);
    const apply = async () => {
      const sender = this.room.localParticipant;
      if (previous && sender.getTrackPublication(Track.Source.Camera)?.track === previous) {
        if (!retry && previous === track && key === this.applied) return;
        await sender.unpublishTrack(previous, false);
      }
      if (previous && previous !== track) previous.stop();
      if (!track || generation !== this.generation || this.closed) return;
      this.applied = undefined;
      this.shaping.follow(undefined);
      this.shaping.choose(
        name === 'local'
          ? choices
          : { ...choices, background: 'none', light: false, framing: false },
        own,
      );
      await this.shaping.prepare(track);
      if (generation !== this.generation || this.closed) return;
      await sender.publishTrack(track, {
        name,
        source: Track.Source.Camera,
        videoCodec: 'h264',
        simulcast: false,
      });
      this.applied = key;
    };
    this.pending = this.pending.catch(() => undefined).then(apply);
    return this.pending;
  }
}

export type CallRoom = Room & { cameras?: CameraRoom };
