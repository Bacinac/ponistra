import {
  type BackgroundOptions,
  VideoTransformer,
  type VideoTransformerInitOptions,
} from '@livekit/track-processors';
import { FaceDetector, FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision';
import vision from 'virtual:vision';
import faceModel from './assets/models/blaze_face_short_range.tflite?url';
import segmenterModel from './assets/models/selfie_segmenter.tflite?url';

// MediaPipe clears the global factory after each model. A worker imports a module only
// once, so restore its exported factory for subsequent models and serialize initialization.
type Files = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;
let loading = Promise.resolve();
function visionTask<T>(create: (files: Files) => Promise<T>) {
  const started = loading.then(async () => {
    const worker = typeof document === 'undefined';
    const files = await FilesetResolver.forVisionTasks(vision, worker);
    if (worker) {
      const loader = await import(/* @vite-ignore */ files.wasmLoaderPath);
      Object.assign(globalThis, { ModuleFactory: loader.default });
    }
    return create(files);
  });
  loading = started.then(
    () => undefined,
    () => undefined,
  );
  return started;
}

/** What the picture is shaped by beside its background. */
export interface Look {
  framing: boolean;
  light: boolean;
  remote?: { device: string; csrf: string };
}

export interface Timing {
  engine: string;
  ms: number;
  slow: boolean;
  compute?: number;
  load?: number;
}

const BUDGET = 40;
const FACES_EVERY = 200;
const FACES_KEPT = 3000;
const LIGHT_EVERY = 500;
const WHOLE: View = { x: 0, y: 0, size: 1 };

/** The part of the picture shown, as fractions of its width and height: a square of the frame's
    own proportions, so that the picture keeps them. */
interface View {
  x: number;
  y: number;
  size: number;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Where the faces in the picture are framed: they fill about a third of its height, their middle
    a little above the picture's, never closer than half the picture. */
function framed(faces: { x: number; y: number; width: number; height: number }): View {
  const size = clamp(Math.max(faces.height * 3, faces.width * 1.8), 0.5, 1);
  return {
    x: clamp(faces.x + faces.width / 2 - size / 2, 0, 1 - size),
    y: clamp(faces.y + faces.height / 2 - size * 0.4, 0, 1 - size),
    size,
  };
}

/** The background segmenter of LiveKit's processors, with the picture framed on the faces and a
    dark one lit before it, and a watch on what each frame costs. */
export class Shaped extends VideoTransformer<BackgroundOptions> {
  framing = false;
  light = false;
  private faces?: FaceDetector;
  private facesLoading?: Promise<void>;
  private stage?: OffscreenCanvas;
  private stageContext?: OffscreenCanvasRenderingContext2D;
  private probe?: OffscreenCanvasRenderingContext2D;
  private view = WHOLE;
  private aim = WHOLE;
  private facesAt = 0;
  private seenAt = 0;
  private lightAt = 0;
  private gain = 1;
  private wantedGain = 1;
  private frames = 0;
  private spent = 0;

  private segmenter?: ImageSegmenter;
  private image?: ImageBitmap;
  private remote?: Look['remote'];
  private snapshot?: OffscreenCanvas;
  private compute?: number;
  private load?: number;
  private generation = new AbortController();
  private blocked = false;
  private lastStarted = 0;
  private slow = false;

  constructor(
    private options: BackgroundOptions,
    private readonly engine: string,
    private readonly measured: (timing: Timing) => void,
    private readonly failed: (error: Error) => void,
  ) {
    super();
  }

  override async init(options: VideoTransformerInitOptions) {
    await super.init(options);
    if (!this.gl) throw new Error('WebGL 2');
    await this.update(this.options);
    if (this.framing) this.loadFaces();
  }

  override async update(options: BackgroundOptions) {
    this.generation.abort();
    this.generation = new AbortController();
    const { signal } = this.generation;
    this.options = options;
    this.blocked = true;
    this.slow = false;
    this.frames = 0;
    this.spent = 0;
    if (!this.gl) return;
    const path = options.imagePath;
    let image: ImageBitmap | undefined;
    if (path) {
      const response = await fetch(path, { signal });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      image = await createImageBitmap(await response.blob());
    }
    if (signal.aborted) {
      image?.close();
      return;
    }
    this.image?.close();
    this.image = image;
    await this.gl.setBackgroundImage(image ?? null);
    if (signal.aborted) return;
    this.gl.setBlurRadius(options.blurRadius ?? null);
    this.gl.setBackgroundDisabled(!!options.backgroundDisabled);
    this.blocked = false;
  }

  shape({ framing, light, remote }: Look) {
    this.remote = remote;
    this.framing = framing;
    this.light = light;
    if (framing && this.gl) this.loadFaces();
  }

  private loadFaces() {
    if (this.facesLoading) return;
    this.facesLoading = visionTask((files) =>
      FaceDetector.createFromOptions(files, {
        baseOptions: {
          modelAssetPath: faceModel,
          delegate: this.engine === 'CPU' ? 'CPU' : 'GPU',
        },
        runningMode: 'VIDEO',
        minDetectionConfidence: 0.6,
      }),
    )
      .then((detector) => {
        if (this.isDisabled) detector.close();
        else this.faces = detector;
      })
      .catch((error: Error) => {
        this.facesLoading = undefined;
        if (!this.isDisabled) this.failed(error);
      });
  }

  private async localMask(frame: VideoFrame, signal: AbortSignal) {
    if (!this.segmenter) {
      const model = await visionTask((files) =>
        ImageSegmenter.createFromOptions(files, {
          baseOptions: {
            modelAssetPath: segmenterModel,
            delegate: this.engine === 'CPU' ? 'CPU' : 'GPU',
          },
          canvas: this.canvas,
          runningMode: 'VIDEO',
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        }),
      );
      if (signal.aborted) {
        model.close();
        return;
      }
      this.segmenter = model;
    }
    this.segmenter.segmentForVideo(frame, performance.now(), (result) => {
      try {
        const mask = result.confidenceMasks?.[0];
        if (!mask) throw new Error('MediaPipe mask');
        this.person(mask.getAsWebGLTexture());
      } finally {
        result.close();
      }
    });
  }

  private person(texture: WebGLTexture) {
    // Our LiveKit shader's second argument distinguishes selfie from background masks.
    const update: (texture: WebGLTexture, person: boolean) => void = this.gl!.updateMask;
    update(texture, true);
  }

  private async serverMask(
    frame: VideoFrame,
    csrf: string,
    signal: AbortSignal,
    gl: WebGL2RenderingContext,
  ) {
    const canvas = (this.snapshot ??= new OffscreenCanvas(256, 256));
    canvas.getContext('2d')!.drawImage(frame, 0, 0, 256, 256);
    const body = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
    if (signal.aborted) return;
    const response = await fetch('/api/meetings/camera', {
      method: 'POST',
      body,
      headers: { 'X-CSRFToken': csrf },
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]),
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const data = new Uint8Array(await response.arrayBuffer());
    if (signal.aborted) return;
    if (data.length !== 256 * 256) throw new Error('GPU mask');
    const compute = response.headers.get('X-Compute-Ms');
    this.compute = compute ? Number(compute) : undefined;
    const load = response.headers.get('X-Compute-Percent');
    this.load = load ? Number(load) : undefined;
    const texture = gl.createTexture();
    if (!texture) throw new Error('WebGL texture');
    try {
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, data);
      this.person(texture);
    } finally {
      gl.deleteTexture(texture);
    }
  }

  override async transform(
    frame: VideoFrame,
    controller: TransformStreamDefaultController<VideoFrame>,
  ) {
    const started = performance.now();
    const { signal } = this.generation;
    let output = frame;
    try {
      if (
        this.blocked ||
        this.isDisabled ||
        signal.aborted ||
        !frame.codedWidth ||
        !frame.codedHeight
      )
        return;
      const interval = this.slow ? Math.min(150, this.spent * 1.25) : 0;
      if (started - this.lastStarted < Math.max(interval, this.remote ? 33 : 0)) return;
      this.lastStarted = started;
      if (this.framing || this.light) output = this.shaped(frame);
      const canvas = this.canvas;
      if (!this.options.backgroundDisabled) {
        const gl = canvas?.getContext('webgl2') as WebGL2RenderingContext | null;
        if (!canvas || !this.gl || !gl || gl.isContextLost()) throw new Error('WebGL 2');
        if (canvas.width !== output.displayWidth) canvas.width = output.displayWidth;
        if (canvas.height !== output.displayHeight) canvas.height = output.displayHeight;
        if (this.remote) await this.serverMask(output, this.remote.csrf, signal, gl);
        else await this.localMask(output, signal);
        if (signal.aborted || this.isDisabled) return;
        this.gl.renderFrame(output);
        controller.enqueue(new VideoFrame(canvas, { timestamp: output.timestamp }));
      } else controller.enqueue(output.clone());
      this.measure(performance.now() - started);
    } catch (error) {
      if (!signal.aborted) {
        this.blocked = true;
        this.failed(error instanceof Error ? error : new Error(String(error)));
      }
    } finally {
      output.close();
    }
  }

  private shaped(frame: VideoFrame): VideoFrame {
    const width = frame.displayWidth;
    const height = frame.displayHeight;
    if (!width || !height) return frame;
    if (!this.stage || this.stage.width !== width || this.stage.height !== height) {
      this.stage = new OffscreenCanvas(width, height);
      this.stageContext = this.stage.getContext('2d') ?? undefined;
    }
    const context = this.stageContext;
    if (!context) return frame;
    const now = performance.now();
    if (this.framing) this.follow(frame, now);
    else this.aim = WHOLE;
    const ease = (from: number, to: number) => from + (to - from) * 0.12;
    this.view = {
      x: ease(this.view.x, this.aim.x),
      y: ease(this.view.y, this.aim.y),
      size: ease(this.view.size, this.aim.size),
    };
    if (this.light && now - this.lightAt >= LIGHT_EVERY) {
      this.lightAt = now;
      this.wantedGain = this.lit(frame);
    }
    this.gain += ((this.light ? this.wantedGain : 1) - this.gain) * 0.1;
    context.filter =
      this.gain > 1.01
        ? `brightness(${this.gain.toFixed(3)}) contrast(1.06) saturate(1.06)`
        : 'none';
    context.drawImage(
      frame,
      this.view.x * width,
      this.view.y * height,
      this.view.size * width,
      this.view.size * height,
      0,
      0,
      width,
      height,
    );
    const shaped = new VideoFrame(this.stage, { timestamp: frame.timestamp });
    frame.close();
    return shaped;
  }

  /** Aims at the faces found five times a second, holding the aim while a face turns away for a
      moment and moving only where the faces moved enough to matter. */
  private follow(frame: VideoFrame, now: number) {
    if (!this.faces || now - this.facesAt < FACES_EVERY) return;
    this.facesAt = now;
    const found = this.faces
      .detectForVideo(frame, now)
      .detections.flatMap((each) => (each.boundingBox ? [each.boundingBox] : []));
    if (found.length === 0) {
      if (now - this.seenAt > FACES_KEPT) this.aim = WHOLE;
      return;
    }
    this.seenAt = now;
    const width = frame.displayWidth;
    const height = frame.displayHeight;
    const left = Math.min(...found.map((box) => box.originX));
    const top = Math.min(...found.map((box) => box.originY));
    const right = Math.max(...found.map((box) => box.originX + box.width));
    const bottom = Math.max(...found.map((box) => box.originY + box.height));
    const aim = framed({
      x: left / width,
      y: top / height,
      width: (right - left) / width,
      height: (bottom - top) / height,
    });
    const moved = Math.max(
      Math.abs(aim.x - this.aim.x),
      Math.abs(aim.y - this.aim.y),
      Math.abs(aim.size - this.aim.size),
    );
    if (moved > 0.04) this.aim = aim;
  }

  /** How much brighter the picture is drawn: a dark one up to twice, one lit enough not at all. */
  private lit(frame: VideoFrame): number {
    this.probe ??=
      new OffscreenCanvas(32, 18).getContext('2d', { willReadFrequently: true }) ?? undefined;
    if (!this.probe) return 1;
    this.probe.drawImage(frame, 0, 0, 32, 18);
    const { data } = this.probe.getImageData(0, 0, 32, 18);
    let sum = 0;
    for (let at = 0; at < data.length; at += 4)
      sum += 0.299 * data[at] + 0.587 * data[at + 1] + 0.114 * data[at + 2];
    const mean = sum / (data.length / 4) / 255;
    return mean < 0.4 ? clamp(0.45 / Math.max(mean, 0.05), 1, 2) : 1;
  }

  private measure(spent: number) {
    this.frames++;
    if (this.frames <= 5) return;
    this.spent = this.spent ? this.spent * 0.95 + spent * 0.05 : spent;
    if (this.frames !== 6 && this.frames % 30 !== 0) return;
    if (this.frames >= 60) this.slow = this.spent > (this.slow ? BUDGET * 0.8 : BUDGET);
    this.measured({
      engine: this.remote?.device ?? this.engine,
      ms: Math.round(this.spent),
      slow: this.slow,
      compute: this.remote ? this.compute : undefined,
      load: this.remote ? this.load : undefined,
    });
  }

  override async destroy() {
    this.generation.abort();
    this.segmenter?.close();
    this.segmenter = undefined;
    this.image?.close();
    this.image = undefined;
    this.faces?.close();
    this.faces = undefined;
    this.facesLoading = undefined;
    await super.destroy();
  }
}
