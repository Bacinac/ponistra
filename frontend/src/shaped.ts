/// <reference types="dom-mediacapture-transform" />
import type { BackgroundOptions } from '@livekit/track-processors';
import type { Track, TrackProcessor, VideoProcessorOptions } from 'livekit-client';
import type { Look, Timing } from './shaper';
import type { Asked, Told } from './shaping.worker';

const webgl2 = () => {
  try {
    const gl = new OffscreenCanvas(1, 1).getContext('webgl2');
    if (!gl) return null;
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|softpipe|software|basic render|warp/i.test(renderer)
      ? 'CPU'
      : renderer;
  } catch {
    return null;
  }
};

export const engine = webgl2();

/** Every effect on the picture needs WebGL 2 and frames the page can read. */
export const SHAPEABLE =
  typeof OffscreenCanvas !== 'undefined' &&
  typeof VideoFrame !== 'undefined' &&
  typeof createImageBitmap !== 'undefined' &&
  !!engine;

/** A browser that hands the camera's frames to a worker as a stream: there the processing runs
    beside the page, whose own work then never delays a frame. */
const OFFLOADED =
  typeof MediaStreamTrackProcessor !== 'undefined' &&
  typeof MediaStreamTrackGenerator !== 'undefined';

const STOP_WAIT = 2000;

/** What the camera's processing is changed by while it runs. */
export interface Shaper {
  shape(look: Look): void;
  update(options: BackgroundOptions): Promise<void>;
}

/** The camera's processing in a worker of its own: the camera's frames go to it as a stream and
    come back as the track sent. */
class Offloaded implements TrackProcessor<Track.Kind.Video>, Shaper {
  readonly name = 'ponistra-camera';
  processedTrack?: MediaStreamTrack;
  private worker?: Worker;
  private generator?: MediaStreamVideoTrackGenerator;

  constructor(
    private options: BackgroundOptions,
    private look: Look,
    private readonly measured: (timing: Timing) => void,
    private readonly failed: (error: Error) => void,
  ) {}

  async init({ track }: VideoProcessorOptions) {
    const worker = new Worker(new URL('./shaping.worker.ts', import.meta.url), {
      type: 'module',
      name: 'ponistra-camera',
    });
    worker.onmessage = ({ data }: MessageEvent<Told>) => {
      if (data.kind === 'timing') this.measured(data.timing);
      else if (data.kind === 'failed') this.failed(new Error(data.message));
    };
    worker.onerror = (event) => {
      event.preventDefault();
      this.failed(new Error(event.message || 'The camera’s processing stopped'));
    };
    const video = track as MediaStreamVideoTrack;
    const processor = new MediaStreamTrackProcessor({ track: video });
    const generator = new MediaStreamTrackGenerator({ kind: 'video', signalTarget: video });
    const { width = 640, height = 480 } = track.getSettings();
    const asked: Asked = {
      kind: 'start',
      readable: processor.readable,
      writable: generator.writable,
      options: this.options,
      look: this.look,
      width,
      height,
    };
    worker.postMessage(asked, [processor.readable, generator.writable]);
    this.worker = worker;
    this.generator = generator;
    this.processedTrack = generator;
  }

  async restart(options: VideoProcessorOptions) {
    await this.destroy();
    await this.init(options);
  }

  async destroy() {
    const worker = this.worker;
    this.worker = undefined;
    if (worker) {
      await new Promise<void>((done) => {
        worker.addEventListener('message', ({ data }: MessageEvent<Told>) => {
          if (data.kind === 'stopped') done();
        });
        worker.postMessage({ kind: 'stop' } satisfies Asked);
        setTimeout(done, STOP_WAIT);
      });
      worker.terminate();
    }
    this.generator?.stop();
    this.generator = undefined;
    this.processedTrack = undefined;
  }

  shape(look: Look) {
    this.look = look;
    this.asked({ kind: 'shape', look });
  }

  async update(options: BackgroundOptions) {
    this.options = { ...this.options, ...options };
    this.asked({ kind: 'update', options });
  }

  private asked(asked: Asked) {
    this.worker?.postMessage(asked);
  }
}

/** A processor for the camera's track and what changes it: in a worker where the browser hands
    it the frames, else on the page as LiveKit's own wrapper runs it. */
export async function shapedOn(
  options: BackgroundOptions,
  look: Look,
  measured: (timing: Timing) => void,
  failed: (error: Error) => void,
): Promise<{ shaper: Shaper; processor: TrackProcessor<Track.Kind.Video> }> {
  // Chromium can terminate a busy renderer when MediaPipe's GPU delegate runs in a worker.
  if (OFFLOADED && engine === 'CPU') {
    const offloaded = new Offloaded(options, look, measured, failed);
    return { shaper: offloaded, processor: offloaded };
  }
  const [{ Shaped }, { ProcessorWrapper }] = await Promise.all([
    import('./shaper'),
    import('@livekit/track-processors'),
  ]);
  const shaper = new Shaped(options, engine!, measured, failed);
  shaper.shape(look);
  return { shaper, processor: new ProcessorWrapper(shaper, 'ponistra-camera') };
}
