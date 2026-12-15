import {
  type RoomOptions,
  type ScreenShareCaptureOptions,
  ScreenSharePresets,
  VideoPresets,
} from 'livekit-client';

export const CAMERA = VideoPresets.h1080.resolution;

/** The layer a tile asks for is counted in the screen's own pixels, or a tile on a display scaled
    to 150 % gets a picture of two thirds its size and stretches it. */
export const ROOM_VIDEO: Partial<RoomOptions> = {
  adaptiveStream: { pixelDensity: 'screen' },
  dynacast: true,
  publishDefaults: {
    videoSimulcastLayers: [VideoPresets.h360, VideoPresets.h720],
    screenShareEncoding: { maxBitrate: 5_000_000, maxFramerate: 15 },
  },
};

/** VP8 stays the codec: for VP9 and AV1 LiveKit overrides a screen's hint with `motion` to get
    round Chrome's screen-sharing encoder, which would drop the tuning for text. */
export const SCREEN: ScreenShareCaptureOptions = {
  resolution: ScreenSharePresets.original.resolution,
  contentHint: 'detail',
};
