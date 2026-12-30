import { TrackEvent } from 'livekit-client';
import type { BackgroundOptions } from '@livekit/track-processors';
import type { AudioCaptureOptions, LocalAudioTrack, LocalVideoTrack } from 'livekit-client';
import { csrfToken, postJson } from './api';
import type { Timing } from './shaper';
import evening from './assets/backdrops/evening.jpg';
import paper from './assets/backdrops/paper.jpg';
import petrol from './assets/backdrops/petrol.jpg';
import sage from './assets/backdrops/sage.jpg';
import type { Shaper } from './shaped';

export const BACKDROPS = { petrol, sage, paper, evening } as const;
type Backdrop = keyof typeof BACKDROPS;
export type Background = 'none' | 'soft' | 'strong' | Backdrop | 'own';

/** What a call does with the camera and the microphone (S2-9), as the account keeps it. */
export interface CallChoices {
  background: Background;
  framing: boolean;
  light: boolean;
  noise: boolean;
  echo: boolean;
  gain: boolean;
}

export const UNCHOSEN: CallChoices = {
  background: 'none',
  framing: false,
  light: false,
  noise: true,
  echo: true,
  gain: true,
};

let processing: Promise<typeof import('./shaped')> | undefined;

/** MediaPipe and LiveKit's processors, loaded once the camera's picture is to be shaped. */
const processed = () => (processing ??= import('./shaped'));

/** Whether this browser can shape the camera's picture at all. */
export const shapeable = () => processed().then(({ SHAPEABLE }) => SHAPEABLE);

const BLUR = { soft: 16, strong: 48 };

function backgroundOf(background: Background, own: string | null): BackgroundOptions {
  if (background === 'soft' || background === 'strong')
    return { blurRadius: BLUR[background], imagePath: undefined, backgroundDisabled: false };
  const image = background === 'own' ? own : background === 'none' ? null : BACKDROPS[background];
  return image
    ? { imagePath: image, blurRadius: undefined, backgroundDisabled: false }
    : { imagePath: undefined, blurRadius: undefined, backgroundDisabled: true };
}

export interface ShapingState {
  timing?: Timing;
  error: Error | null;
}

export class Shaping {
  private track?: LocalVideoTrack;
  private current?: Shaper;
  private queue = Promise.resolve();
  private remote?: string;
  private timing?: Timing;
  private error: Error | null = null;
  private paused = false;
  private readonly unmuted = () => this.apply();

  constructor(
    private choices: CallChoices,
    private own: string | null,
    private readonly told: (state: ShapingState) => void,
    private readonly signed = true,
  ) {}

  follow(track: LocalVideoTrack | undefined) {
    if (track === this.track) return;
    this.track?.off(TrackEvent.Unmuted, this.unmuted);
    track?.on(TrackEvent.Unmuted, this.unmuted);
    this.track = track;
    this.current = undefined;
    this.paused = false;
    this.apply();
  }

  async prepare(track: LocalVideoTrack) {
    this.follow(track);
    await this.queue;
    if (
      track !== this.track ||
      this.error ||
      (this.choices.background !== 'none' && !track.getProcessor()?.processedTrack)
    )
      throw this.error ?? new Error('Camera processor');
  }

  choose(choices: CallChoices, own: string | null, remote?: string) {
    this.choices = choices;
    this.own = own;
    this.remote = remote;
    this.apply();
  }

  retry() {
    this.apply();
  }

  private report(event: string, reason?: string) {
    if (this.signed)
      void postJson('/api/meetings/camera/report', {
        event,
        engine: this.timing?.engine ?? this.remote,
        ms: this.timing?.ms,
        reason,
      }).catch(() => undefined);
  }

  private failed(error: Error) {
    if (this.error) return;
    this.error = error;
    this.report(
      'failed',
      error.name +
        (/^(WebGL|GPU mask|MediaPipe mask|ModuleFactory not set|HTTP |Background$)/.test(
          error.message,
        )
          ? ' ' + error.message
          : ''),
    );
    this.told({ error, timing: this.timing });
  }

  private apply() {
    this.queue = this.queue.then(async () => {
      const track = this.track;
      this.error = null;
      this.timing = undefined;
      this.told({ error: null });
      if (!track || track.mediaStreamTrack.readyState === 'ended') return;
      try {
        const { background, framing, light } = this.choices;
        if (background === 'none' && !framing && !light) {
          if (track.getProcessor()) await track.stopProcessor();
          this.current = undefined;
        } else {
          if (
            background !== 'none' &&
            !track.getProcessor() &&
            track.sender &&
            !track.isUpstreamPaused
          ) {
            await track.pauseUpstream();
            this.paused = true;
          }
          const { SHAPEABLE, shapedOn } = await processed();
          if (!SHAPEABLE) throw new Error('WebGL 2');
          const options = backgroundOf(background, this.own);
          if (background !== 'none' && options.backgroundDisabled) throw new Error('Background');
          const look = {
            framing,
            light,
            remote:
              background !== 'none' && this.remote
                ? { device: this.remote, csrf: csrfToken() }
                : undefined,
          };
          if (track.getProcessor() && this.current) {
            this.current.shape(look);
            await this.current.update(options);
          } else {
            const { shaper, processor } = await shapedOn(
              options,
              look,
              (timing) => {
                if (track !== this.track || this.error) return;
                const wasSlow = this.timing?.slow ?? false;
                this.timing = timing;
                if (wasSlow !== timing.slow) this.report(timing.slow ? 'slow' : 'recovered');
                this.told({ timing, error: null });
              },
              (error) => {
                if (track === this.track) this.failed(error);
              },
            );
            if (track !== this.track) return;
            await track.setProcessor(processor);
            this.current = shaper;
          }
        }
        if (this.paused && track === this.track) {
          await track.resumeUpstream();
          this.paused = false;
        }
      } catch (error) {
        if (track !== this.track) return;
        this.failed(error instanceof Error ? error : new Error(String(error)));
        if (!track.getProcessor() && track.sender && !track.isUpstreamPaused) await track.mute();
      }
    });
  }
}

/** The microphone's constraints for the browser's own processing of the sound. */
export function soundOf(choices: CallChoices): AudioCaptureOptions {
  return {
    noiseSuppression: choices.noise,
    echoCancellation: choices.echo,
    autoGainControl: choices.gain,
  };
}

const pending = new WeakMap<LocalAudioTrack, AudioCaptureOptions>();

/** Gives the microphone what the user chose of the sound's processing. The browser applies it
    only to a track taken anew, and a muted one would come back live, so a muted microphone takes
    it as it is turned on again. */
export async function resound(track: LocalAudioTrack, choices: CallChoices) {
  const deviceId = track.mediaStreamTrack.getSettings().deviceId;
  const options = { ...soundOf(choices), deviceId: deviceId ? { ideal: deviceId } : undefined };
  if (!track.isMuted) return track.restartTrack(options);
  if (!pending.has(track))
    track.once(TrackEvent.Unmuted, () => {
      const waiting = pending.get(track);
      pending.delete(track);
      if (waiting) void track.restartTrack(waiting);
    });
  pending.set(track, options);
}
