import { afterEach, expect, it, vi } from 'vitest';
import { videoCodec } from './videoQuality';

afterEach(() => vi.unstubAllGlobals());

it('selects H.264 only for a smooth and efficient two-way camera', async () => {
  const rtc = { getCapabilities: () => ({ codecs: [{ mimeType: 'video/H264' }] }) };
  vi.stubGlobal('RTCRtpSender', rtc);
  vi.stubGlobal('RTCRtpReceiver', rtc);
  const supported = { supported: true, smooth: true, powerEfficient: true };
  const media = {
    encodingInfo: vi.fn().mockResolvedValue(supported),
    decodingInfo: vi.fn().mockResolvedValue(supported),
  };
  vi.stubGlobal('navigator', { mediaCapabilities: media });
  expect(await videoCodec()).toBe('h264');
  media.encodingInfo.mockResolvedValueOnce({ ...supported, powerEfficient: false });
  expect(await videoCodec()).toBe('vp8');
  media.decodingInfo.mockResolvedValueOnce({ ...supported, smooth: false });
  expect(await videoCodec()).toBe('vp8');
  media.encodingInfo.mockRejectedValueOnce(new TypeError());
  expect(await videoCodec()).toBe('vp8');
  vi.stubGlobal('RTCRtpReceiver', { getCapabilities: () => ({ codecs: [] }) });
  expect(await videoCodec()).toBe('vp8');
});
