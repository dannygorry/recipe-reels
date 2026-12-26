// A video file shared to the app -> the AI watches it (Gemini), or a transcript + still frames made on the phone.
// The video itself belongs to the recipe (see import/savedVideo.ts); this never deletes it.
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { AudioExtract } from '../modules/audio-extract';
import { APP_NAME } from './appInfo';
import { TranscribeError } from './errors';
import type { GeminiVideo } from './ai';
import type { SavedVideo } from './import/savedVideo';

const MAX_SECONDS = 10 * 60;
const MEDIA_FILE = /^(video-\d+\.mp4|audio-\d+\.wav|frame-\d+-\d+\.jpg)$/;
// Spread through the video, so on-screen text (ingredients, amounts) is likely to be caught when the
// video itself can't be sent to Gemini.
const FRAME_POSITIONS = [0.03, 0.1, 0.18, 0.26, 0.34, 0.42, 0.5, 0.58, 0.66, 0.74, 0.82, 0.9, 0.98];
const FRAME_SIZE = 768;

// A still from a video, or one of a photo post's pictures.
export type VideoFrame = { file: File; timeMs?: number; mediaType: string };

export type VideoResult = {
  // When Gemini got the whole video: its copy (the caller deletes it from Google once the recipe is made).
  gemini?: GeminiVideo;
  // The video and its length, for taking the photo still and, for Claude, frames through the whole video.
  video?: { file: File; durationMs: number };
  transcript?: string; // '' when the video has no speech
  transcriptNote?: string; // why there's no transcript
  frames: VideoFrame[]; // cache files: the caller keeps one and deletes the rest
};

export function canListen(): boolean {
  return (Platform.OS === 'android' || Platform.OS === 'ios') && AudioExtract != null;
}

// `geminiKey`: send the whole video to Gemini. Otherwise (or if that fails) the phone listens to it.
// Failures are reported in the result rather than thrown.
export async function processVideo(
  saved: SavedVideo,
  onStep: (step: string) => void,
  opts: { geminiKey?: string } = {},
): Promise<VideoResult> {
  if (!canListen() || !AudioExtract) {
    throw new TranscribeError('Reading videos needs the installed app (not Expo Go).');
  }
  const video = saved.file;
  const result: VideoResult = { frames: [] };
  onStep('Looking at the video…');
  let durationMs = 0;
  try {
    const out = await AudioExtract.extractFramesAsync(video.uri, Paths.cache.uri, FRAME_POSITIONS, FRAME_SIZE);
    durationMs = out.durationMs;
    result.frames = out.frames.map((f) => ({ file: new File(f.uri), timeMs: f.timeMs, mediaType: 'image/jpeg' }));
  } catch {
    // No stills: the recipe keeps the post's thumbnail, if any.
  }
  result.video = { file: video, durationMs };

  // Best: Gemini watches and listens to the whole video, including any text on screen.
  if (opts.geminiKey) {
    try {
      // Loaded here so the rest of the app (and its tests) don't need the upload module.
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded only when needed, on purpose
      const { uploadVideo } = require('./geminiFiles') as typeof import('./geminiFiles');
      result.gemini = await uploadVideo(opts.geminiKey, video, saved.mimeType, onStep);
      return result; // listened to on the phone later only if Claude is needed after all
    } catch {
      // Fall back to listening on the phone.
    }
  }
  Object.assign(result, await listenToVideo(video, onStep));
  return result;
}

// What's said in the video, using the phone's own speech recognition.
export async function listenToVideo(
  video: File,
  onStep: (step: string) => void,
): Promise<{ transcript?: string; transcriptNote?: string }> {
  if (!AudioExtract) return { transcriptNote: "Couldn't read the video's audio." };
  const wav = new File(Paths.cache, `audio-${Date.now()}.wav`);
  try {
    onStep('Getting the audio…');
    let extracted;
    try {
      extracted = await AudioExtract.extractWavAsync(video.uri, wav.uri, MAX_SECONDS);
    } catch (e) {
      return {
        transcriptNote: /no audio track/i.test(String(e)) ? 'This video has no sound.' : "Couldn't read the video's audio.",
      };
    }
    onStep('Listening to the video…');
    try {
      // Loaded here, not at the top, so the app still starts where the speech module is missing.
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded only when needed, on purpose
      const { transcribeWav } = require('./transcribe') as typeof import('./transcribe');
      const transcript = await transcribeWav(extracted.uri, extracted.durationMs);
      return transcript ? { transcript } : { transcript: '', transcriptNote: 'No speech in this video.' };
    } catch (e) {
      return { transcriptNote: listenErrorMessage(e) };
    }
  } finally {
    deleteQuietly(wav);
  }
}

// For Claude, which can't take video files: frames about one a second through the whole video (at most 60),
// so it can follow everything that's shown and read every bit of text on screen.
export const MAX_WATCH_FRAMES = 60;
export async function watchVideo(
  video: { file: File; durationMs: number },
  onStep: (step: string) => void,
): Promise<VideoFrame[]> {
  if (!AudioExtract || !video.durationMs) return [];
  const count = Math.min(Math.max(Math.round(video.durationMs / 1000), FRAME_POSITIONS.length), MAX_WATCH_FRAMES);
  const fractions = Array.from({ length: count }, (_, i) => (i + 0.5) / count);
  onStep(`Watching the video (${count} frames)…`);
  try {
    let out;
    try {
      out = await AudioExtract.extractExactFramesAsync(video.file.uri, Paths.cache.uri, fractions, FRAME_SIZE);
    } catch {
      // Older app builds only have the faster (nearest keyframe) version.
      out = await AudioExtract.extractFramesAsync(video.file.uri, Paths.cache.uri, fractions, FRAME_SIZE);
    }
    return out.frames.map((f) => ({ file: new File(f.uri), timeMs: f.timeMs, mediaType: 'image/jpeg' }));
  } catch {
    return [];
  }
}

// One still from the video at a moment in time, for the recipe's photo.
export async function stillAt(video: File, timeMs: number, durationMs: number): Promise<VideoFrame | null> {
  if (!AudioExtract || !durationMs) return null;
  const fraction = Math.min(Math.max(timeMs / durationMs, 0), 0.999);
  try {
    const { frames } = await AudioExtract.extractFramesAsync(video.uri, Paths.cache.uri, [fraction], FRAME_SIZE);
    return frames[0] ? { file: new File(frames[0].uri), timeMs: frames[0].timeMs, mediaType: 'image/jpeg' } : null;
  } catch {
    return null;
  }
}

export function deleteQuietly(...files: File[]): void {
  for (const f of files) {
    try {
      if (f.exists) f.delete();
    } catch {
      // Cache files; Android clears them eventually.
    }
  }
}

// Deletes audio and stills left behind if the app was closed while processing (and videos left by older
// versions), and backup files made for sharing (they hold every recipe).
// Only call this when nothing is being processed (e.g. at startup).
export function deleteLeftoverMedia(): void {
  try {
    for (const item of new Directory(Paths.cache).list()) {
      if (
        item instanceof File &&
        (MEDIA_FILE.test(item.name) || item.name.startsWith(`${APP_NAME} backup `))
      ) {
        item.delete();
      }
    }
  } catch {
    // Nothing to clean up, or the cache isn't readable; Android clears it eventually.
  }
}

// Keeps a still as the recipe's photo, in the app's permanent storage. Returns its URI.
export async function keepAsPhoto(frame: File, recipeId: string, opts: { keepFrame?: boolean } = {}): Promise<string> {
  const dir = new Directory(Paths.document, 'photos');
  if (!dir.exists) dir.create();
  const dest = new File(dir, `${recipeId}-${Date.now()}.jpg`);
  await frame.copy(dest);
  if (!opts.keepFrame) deleteQuietly(frame);
  return dest.uri;
}

export function deletePhoto(uri: string | undefined): void {
  if (uri?.startsWith('file:')) deleteQuietly(new File(uri));
}

export function listenErrorMessage(e: unknown): string {
  if (e instanceof TranscribeError) return e.message;
  return "Couldn't read the video.";
}
