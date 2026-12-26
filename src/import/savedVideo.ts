// A video file shared to the app (or picked in it), kept with its recipe in Paths.document/videos/<recipe id>/ until
// the recipe has been made from it. Then it's deleted, as videos are large; the recipe keeps its photo and text.
// A recipe that failed keeps its video, so it can be tried again.
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { videoType, type VideoType } from '../videoType';

export const MAX_VIDEO_BYTES = 150 * 1024 * 1024; // the most the AI accepts in one upload

export type SavedVideo = { file: File; mimeType: VideoType['mimeType'] };

export class VideoFileError extends Error {}

function folder(recipeId: string): Directory {
  return new Directory(Paths.document, 'videos', recipeId);
}

function readHead(file: File): Uint8Array {
  const handle = file.open(FileMode.ReadOnly);
  try {
    return handle.readBytesSync(16);
  } finally {
    handle.close();
  }
}

// Opens the phone's picker for one video. Returns null if cancelled.
export async function pickVideo(): Promise<File | null> {
  const picked = await File.pickFileAsync({ mimeTypes: ['video/*'] });
  return picked.canceled ? null : picked.result;
}

// Copies the video into the recipe's folder, replacing any earlier one. Throws VideoFileError if it can't be used.
export async function saveVideo(recipeId: string, source: File): Promise<void> {
  const size = source.size ?? 0;
  if (!size) throw new VideoFileError("That video couldn't be read.");
  if (size > MAX_VIDEO_BYTES) throw new VideoFileError('That video is too large. Use one under 150 MB.');
  let type: VideoType | null;
  try {
    type = videoType(readHead(source));
  } catch {
    throw new VideoFileError("That video couldn't be read.");
  }
  if (!type) throw new VideoFileError("That file isn't a video the app can read. Use an MP4 video.");
  deleteSavedVideo(recipeId);
  const dir = folder(recipeId);
  dir.create({ intermediates: true });
  try {
    await source.copy(new File(dir, `video.${type.ext}`));
  } catch {
    deleteSavedVideo(recipeId);
    throw new VideoFileError("That video couldn't be saved. Check the phone has space.");
  }
}

// The recipe's video, if it still has one.
export function findSavedVideo(recipeId: string): SavedVideo | null {
  try {
    const dir = folder(recipeId);
    if (!dir.exists) return null;
    for (const item of dir.list()) {
      if (!(item instanceof File) || !item.name.startsWith('video.')) continue;
      const type = videoType(readHead(item));
      if (type) return { file: item, mimeType: type.mimeType };
    }
  } catch {
    // Treated as no video.
  }
  return null;
}

export function hasSavedVideo(recipeId: string): boolean {
  try {
    return folder(recipeId).exists;
  } catch {
    return false;
  }
}

export function deleteSavedVideo(recipeId: string): void {
  try {
    const dir = folder(recipeId);
    if (dir.exists) dir.delete();
  } catch {
    // Nothing to clean up.
  }
}
