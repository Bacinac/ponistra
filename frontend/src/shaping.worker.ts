import type { BackgroundOptions, VideoTransformerInitOptions } from '@livekit/track-processors';
import { type Look, type Shaped, shaperOf } from './shaper';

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
  | { kind: 'shape'; look: Look };

/** What the worker tells the page: the device cannot keep up, or the processing failed. */
export type Told = { kind: 'strained' } | { kind: 'failed'; message: string };

const tell = (told: Told) => postMessage(told);
const failed = (error: Error) => tell({ kind: 'failed', message: error.message });

let shaped: Shaped | undefined;

async function started(asked: Extract<Asked, { kind: 'start' }>) {
  const shaper = shaperOf(asked.options, () => tell({ kind: 'strained' }), failed);
  shaped = shaper;
  shaper.shape(asked.look);
  // No element in a worker: the frames come by the stream alone.
  await shaper.init({
    outputCanvas: new OffscreenCanvas(asked.width, asked.height),
  } as VideoTransformerInitOptions);
  if (!shaper.transformer) throw new Error('The camera’s processing has no stream');
  await asked.readable.pipeThrough(shaper.transformer).pipeTo(asked.writable);
}

addEventListener('message', ({ data }: MessageEvent<Asked>) => {
  if (data.kind === 'start') started(data).catch(failed);
  else if (data.kind === 'update') shaped?.update(data.options).catch(failed);
  else shaped?.shape(data.look);
});
