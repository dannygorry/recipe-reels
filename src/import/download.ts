// The video behind a TikTok or Instagram link, downloaded and kept with its recipe like a video you shared
// (see savedVideo.ts), so the rest of the import is the same for both.
import { deleteQuietly, type VideoFrame } from '../listen';
import type { Recipe } from '../storage';
import { downloadPhotos, downloadVideo, findMedia, VideoError } from '../video';
import { saveVideo, VideoFileError } from './savedVideo';

// Not needed when there's already a video, or the phone already heard it (unless the video is asked for again).
export function needsDownload(r: Recipe, hasSaved: boolean, relisten?: boolean): boolean {
  if (hasSaved || (r.source !== 'TikTok' && r.source !== 'Instagram')) return false;
  return !!relisten || r.transcript === undefined || !!r.photoPost || !!r.watched;
}

export type Download =
  | { kind: 'video' } // stored with saveVideo
  | { kind: 'photos'; frames: VideoFrame[] } // a TikTok slideshow's pictures
  | { kind: 'none'; note: string };

// Never throws: without the video the recipe is still made from the post's text.
// `direct`: the video's own address, when already known (Instagram).
export async function downloadForRecipe(
  id: string,
  url: string,
  onStep: (step: string) => void,
  direct?: { url: string | null; note?: string },
): Promise<Download> {
  try {
    onStep('Downloading video…');
    const media = await findMedia(url, direct?.url, direct?.note);
    if (media.kind === 'photos') {
      onStep(`Downloading ${media.urls.length} photos…`);
      const photos = await downloadPhotos(media);
      return { kind: 'photos', frames: photos.map((p) => ({ file: p.file, mediaType: p.mediaType })) };
    }
    const video = await downloadVideo(media);
    try {
      await saveVideo(id, video);
    } finally {
      deleteQuietly(video);
    }
    return { kind: 'video' };
  } catch (e) {
    const known = e instanceof VideoError || e instanceof VideoFileError;
    return { kind: 'none', note: known ? e.message : "Couldn't download the video." };
  }
}

// "Make it again": only a video you added yourself has to be picked again; a link is downloaded again.
export function remakeNeedsFile(r: Recipe, hasSaved: boolean): boolean {
  return r.source === 'Video' && !hasSaved && !!r.watched;
}

// The Instagram recipes worth another try once logged in: nothing to read, or no video. Ones you edited are left alone.
export function instagramToRetry(recipes: Recipe[]): Recipe[] {
  return recipes.filter(
    (r) =>
      r.source === 'Instagram' &&
      r.status !== 'processing' &&
      !r.edited &&
      (!r.caption || !!r.videoNote || (r.transcript === undefined && !r.watched)),
  );
}
