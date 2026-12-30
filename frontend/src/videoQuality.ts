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

export async function videoCodec(): Promise<'h264' | 'vp8'> {
  try {
    const media = navigator.mediaCapabilities;
    const h264 = (codec: { mimeType: string }) => codec.mimeType.toLowerCase() === 'video/h264';
    if (
      !RTCRtpSender.getCapabilities('video')?.codecs.some(h264) ||
      !RTCRtpReceiver.getCapabilities('video')?.codecs.some(h264)
    )
      return 'vp8';
    const video = {
      contentType: 'video/H264',
      width: CAMERA.width,
      height: CAMERA.height,
      bitrate: 3_000_000,
      framerate: 30,
    };
    const [send, receive] = await Promise.all([
      media.encodingInfo({ type: 'webrtc', video } as MediaEncodingConfiguration),
      media.decodingInfo({ type: 'webrtc', video } as MediaDecodingConfiguration),
    ]);
    if (
      send.supported &&
      send.smooth &&
      send.powerEfficient &&
      receive.supported &&
      receive.smooth &&
      receive.powerEfficient
    )
      return 'h264';
  } catch {
    // Some WebRTC implementations support only file playback queries.
  }
  return 'vp8';
}

export const SCREEN: ScreenShareCaptureOptions = {
  resolution: ScreenSharePresets.original.resolution,
  contentHint: 'detail',
};
