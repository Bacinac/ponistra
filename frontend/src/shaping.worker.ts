import type { BackgroundOptions, VideoTransformerInitOptions } from '@livekit/track-processors';
import { type Look, Shaped, type Timing } from './shaper';

/** What the page asks of the camera's processing in its worker. */
export type Asked =
  | {
      kind: 'start';
      readable: ReadableStream<VideoFrame>;
      writable: WritableStream<VideoFrame>;
      options: BackgroundOptions;
      look: Look;
      width: number;
      height: number;
    }
  | { kind: 'update'; options: BackgroundOptions }
  | { kind: 'shape'; look: Look }
  | { kind: 'stop' };

/** What the worker tells the page: the device cannot keep up, the processing failed, or it has
    let go of the camera's stream and its graphics. */
export type Told =
  { kind: 'timing'; timing: Timing } | { kind: 'failed'; message: string } | { kind: 'stopped' };

const tell = (told: Told) => postMessage(told);
const failed = (error: Error) => tell({ kind: 'failed', message: error.message });

let shaped: Shaped | undefined;
const stopping = new AbortController();

async function started(asked: Extract<Asked, { kind: 'start' }>) {
  const shaper = new Shaped(
    asked.options,
    'CPU',
    (timing) => tell({ kind: 'timing', timing }),
    failed,
  );
  shaped = shaper;
  shaper.shape(asked.look);
  // No element in a worker: the frames come by the stream alone.
  await shaper.init({
    outputCanvas: new OffscreenCanvas(asked.width, asked.height),
  } as VideoTransformerInitOptions);
  if (!shaper.transformer) throw new Error('The camera’s processing has no stream');
  await asked.readable
    .pipeThrough(shaper.transformer)
    .pipeTo(asked.writable, { signal: stopping.signal });
}

async function stopped() {
  stopping.abort();
  await shaped?.destroy();
  tell({ kind: 'stopped' });
}

addEventListener('message', ({ data }: MessageEvent<Asked>) => {
  if (data.kind === 'start')
    started(data).catch((error: Error) => stopping.signal.aborted || failed(error));
  else if (data.kind === 'update') shaped?.update(data.options).catch(failed);
  else if (data.kind === 'shape') shaped?.shape(data.look);
  else stopped().catch(failed);
});
