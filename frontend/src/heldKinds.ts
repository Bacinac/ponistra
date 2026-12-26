/** What a file holds, shown by its kind rather than as its bytes (D23): read by the server from
 * the bytes, wherever the file is kept. */
export type HeldKind = 'picture' | 'archive' | 'message' | 'cards' | 'events' | 'markdown';

const PICTURES = [
  'image/bmp',
  'image/vnd.microsoft.icon',
  'image/tiff',
  'image/vnd.adobe.photoshop',
];
const ARCHIVES = [
  'application/zip',
  'application/x-tar',
  'application/gzip',
  'application/x-bzip2',
  'application/x-xz',
  'application/zstd',
  'application/x-lz4',
  'application/x-7z-compressed',
  'application/vnd.rar',
  'application/x-iso9660-image',
  'application/vnd.ms-cab-compressed',
  'application/x-lzh-compressed',
  'application/x-xar',
];
const MESSAGES = ['eml', 'mht', 'mhtml'];
const MARKDOWN_NAMES = ['md', 'markdown'];

export function heldKind(mediaType: string | null, extension: string | null): HeldKind | null {
  const named = extension?.toLowerCase() ?? '';
  if (!mediaType) return null;
  if (PICTURES.includes(mediaType)) return 'picture';
  if (ARCHIVES.includes(mediaType)) return 'archive';
  if (mediaType === 'application/vnd.ms-outlook') return 'message';
  if (mediaType === 'text/vcard') return 'cards';
  if (mediaType === 'text/calendar') return 'events';
  if (mediaType === 'text/plain' && MESSAGES.includes(named)) return 'message';
  if (mediaType === 'text/plain' && MARKDOWN_NAMES.includes(named)) return 'markdown';
  return null;
}
