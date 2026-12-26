import { useEffect, useState } from 'react';
import { answered } from '../api';
import { EDITABLE } from './edits';

/** The image upright as its file stores it, once it is read: `failed` where it cannot be,
 * `unsupported` where it is of a kind that is not edited. */
export function useBitmap(src: string | null): ImageBitmap | 'failed' | 'unsupported' | null {
  type Loaded = ImageBitmap | 'failed' | 'unsupported';
  const [loaded, setLoaded] = useState<{ src: string; bitmap: Loaded } | null>(null);
  useEffect(() => {
    if (src === null) return;
    let live = true;
    let made: ImageBitmap | null = null;
    const load = async (): Promise<Loaded> => {
      const response = await answered(src);
      if (!response.ok) throw new Error(`${response.status} ${src}`);
      const blob = await response.blob();
      if (!EDITABLE.has(blob.type)) return 'unsupported';
      made = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      return made;
    };
    load()
      .then((bitmap) => {
        if (live) setLoaded({ src, bitmap });
        else made?.close();
      })
      .catch((error: unknown) => {
        console.error(error);
        if (live) setLoaded({ src, bitmap: 'failed' });
      });
    return () => {
      live = false;
      made?.close();
    };
  }, [src]);
  return loaded !== null && loaded.src === src ? loaded.bitmap : null;
}
