// What the list and the recipe page say about a recipe that isn't ready.
import { isVideoSource } from './links';
import type { Recipe } from './storage';

export function statusLabel(r: Recipe): string | null {
  switch (r.status) {
    case 'processing':
      return r.progress ?? 'Making recipe…';
    case 'needs-key':
      return 'Add an AI key in Settings first.';
    case 'error':
      return r.error ?? 'Something went wrong';
    case 'ready':
      return null;
    default:
      return isVideoSource(r.source) ? 'Nothing to read yet. Add the video, or paste the caption' : "Couldn't read this. Tap Try again";
  }
}
