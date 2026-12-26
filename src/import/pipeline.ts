// Making a recipe: the post's caption, the video (downloaded from the link, or shared) or a slideshow's pictures,
// the creator's comments and linked pages, or photos of a recipe go to the AI, and its answer becomes one recipe (or
// several, for a video with several dishes).
// Plain functions working on the recipe book through `Book`, so the screens only start them.
import type { File } from 'expo-file-system';
import { extractRecipe, PROVIDER_NAME, RecipeError, type GeminiVideo } from '../ai';
import { gatherExtras, readRecipePage, type Extras } from '../extras';
import { fetchPostInfo, type InstagramLogin, type PostInfo } from '../fetchPost';
import { deleteVideo as deleteGeminiVideo } from '../geminiFiles';
import { fetchInstagramWithLogin, isInstagramConnected } from '../instagram';
import { detectSource, extractUrl, isWebLink } from '../links';
import {
  canListen,
  deletePhoto,
  deleteQuietly,
  keepAsPhoto,
  listenErrorMessage,
  listenToVideo,
  processVideo,
  stillAt,
  watchVideo,
  type VideoFrame,
} from '../listen';
import { loadUnits } from '../units';
import { afterFailure } from '../retry';
import { normalizeTags, tagCounts } from '../search';
import { getAIs, type AI } from '../settings';
import { groupOf, type Recipe } from '../storage';
import { downloadForRecipe, needsDownload } from './download';
import { loadPagePhotos } from './pagePhotos';
import { deleteSavedVideo, findSavedVideo } from './savedVideo';

// The recipe book, as the import sees it. `set` and `update` apply at once, so `get` is always current.
export type Book = {
  get: () => Recipe[];
  set: (fn: (prev: Recipe[]) => Recipe[]) => void;
  update: (id: string, patch: Partial<Recipe>) => void;
};

// `caption` replaces the post text; `relisten` reads the video again (if the recipe still has it); `auto`: the app retrying by itself,
// which counts towards the retry limit (asked for by the user, the count starts again).
export type MakeOptions = { caption?: string; relisten?: boolean; auto?: boolean };

type VideoMedia = {
  extras?: Extras;
  transcript?: string;
  frames: VideoFrame[];
  photoPost: boolean;
  gemini?: GeminiVideo;
  video?: { file: File; durationMs: number };
  watchFrames?: VideoFrame[]; // frames about a second apart, taken for Claude; deleted afterwards
};

const instagramLogin: InstagramLogin = { connected: isInstagramConnected, fetch: fetchInstagramWithLogin };

// Caption + the video -> AI -> recipe, keeping a still of the dish as the photo.
// Gemini gets the video file itself; Claude gets frames about a second apart plus what the phone heard.
// If the first AI fails (and Settings allows a backup), the next one is tried.
async function finishRecipe(
  book: Book,
  id: string,
  current: Recipe,
  ais: AI[],
  text: string | undefined,
  author: string | undefined,
  media: VideoMedia,
): Promise<void> {
  const { frames, photoPost, gemini, video, extras } = media;
  const hasExtras = !!(extras?.linkedRecipe || extras?.creatorComments.length);
  if (!text && !media.transcript && !frames.length && !gemini && !video && !hasExtras) {
    const tried = book.get().find((r) => r.id === id)?.attempts;
    book.update(id, { status: 'needs-caption', progress: undefined, ...afterFailure(tried, true, Date.now()) });
    return;
  }
  const existingTags = tagCounts(book.get()).map((t) => t.tag);
  const toBase64 = (list: VideoFrame[]) =>
    Promise.all(
      list.map(async (f) => ({ base64: await f.file.base64(), timeMs: f.timeMs, mediaType: f.mediaType })),
    ).catch(() => []);
  const onStep = (step: string) => book.update(id, { progress: step });

  // What Claude needs from a video: frames through all of it, and what's said (if not heard yet).
  const prepareForClaude = async () => {
    if (!video || photoPost) return;
    if (!media.watchFrames) media.watchFrames = await watchVideo(video, onStep);
    if (media.transcript === undefined) {
      const heard = await listenToVideo(video.file, onStep);
      media.transcript = heard.transcript;
      book.update(id, { transcript: heard.transcript, transcriptNote: heard.transcriptNote });
    }
  };

  try {
    let result;
    let used: { ai: AI; frames: VideoFrame[]; video: boolean; watched: boolean } | null = null;
    let lastError: unknown;
    const units = await loadUnits();
    for (const ai of ais) {
      const name = PROVIDER_NAME[ai.provider];
      const ask = (stills: Awaited<ReturnType<typeof toBase64>>, opts: { video?: boolean; watched?: boolean }) =>
        extractRecipe(ai, {
          url: current.url,
          caption: text ?? null,
          transcript: media.transcript || null,
          author: author ?? null,
          video: opts.video ? gemini : null,
          watchedFrames: opts.watched,
          frames: stills,
          photoPost,
          existingTags,
          creatorComments: extras?.creatorComments,
          linkedRecipe: extras?.linkedRecipe,
          origin: current.source === 'Photo' ? 'photos' : current.source === 'Other' ? 'page' : undefined,
          units,
        });
      try {
        if (ai.provider === 'gemini' && gemini) {
          onStep(`${name} is writing the recipe…`);
          try {
            result = await ask([], { video: true });
            used = { ai, frames: [], video: true, watched: true };
          } catch (e) {
            if (e instanceof RecipeError && /doesn't look like a recipe/.test(e.message)) throw e;
            // Watching the video failed (e.g. too long for the free tier): try again from the stills,
            // with what the phone hears.
            if (media.transcript === undefined && video) {
              const heard = await listenToVideo(video.file, onStep);
              media.transcript = heard.transcript;
              book.update(id, { transcript: heard.transcript, transcriptNote: heard.transcriptNote });
            }
            onStep(`${name} is writing the recipe…`);
            result = await ask(await toBase64(frames), {});
            used = { ai, frames, video: false, watched: false };
          }
        } else {
          if (ai.provider === 'claude') await prepareForClaude();
          const watched = ai.provider === 'claude' && !!media.watchFrames?.length;
          const list = watched ? media.watchFrames! : frames;
          onStep(`${name} is writing the recipe…`);
          result = await ask(await toBase64(list), { watched });
          used = { ai, frames: list, video: false, watched };
        }
        break;
      } catch (e) {
        if (e instanceof RecipeError && /doesn't look like a recipe/.test(e.message)) throw e;
        lastError = e;
      }
    }
    if (!result || !used) throw lastError ?? new RecipeError('Add an AI key in Settings first.');

    const name = PROVIDER_NAME[used.ai.provider];
    const shared: Partial<Recipe> = {
      status: 'ready',
      metric: true,
      units,
      stepAmounts: true,
      watched: used.watched || undefined,
      ...(used.video
        ? { transcriptNote: `${name} watched and listened to the whole video.` }
        : used.watched
          ? {
              transcriptNote: media.transcript
                ? `${name} watched the video frame by frame, with what the phone heard being said.`
                : `${name} watched the video frame by frame.`,
            }
          : {}),
      sourceLink: extras?.linkedRecipe?.url,
      edited: undefined,
      progress: undefined,
      attempts: undefined,
      nextRetryAt: undefined,
    };

    // One video can hold several dishes: the first goes in this recipe, the others in recipes of their own
    // (reusing the ones made last time, so remaking keeps their place, tags and servings).
    const now = book.get();
    const latest = now.find((r) => r.id === id);
    if (!latest) return; // deleted while it was being made
    const groupKey = latest.groupId ?? id;
    const others = groupOf(now, latest).filter((r) => r.id !== id);
    const single = result.length === 1;
    const targets = result.map((_, i) => (i === 0 ? latest : others[i - 1]));
    const ids = targets.map((t, i) => t?.id ?? `${groupKey}-${i}-${Date.now()}`);

    const made: Recipe[] = [];
    for (let i = 0; i < result.length; i++) {
      const { photoFrame, photoTimeSec, tags: suggestedTags, ...recipe } = result[i];
      const before = targets[i];
      const rid = ids[i];
      const tags = before?.tagsEdited ? before.tags : normalizeTags(suggestedTags).slice(0, 6);

      // The photo: the moment Gemini picked in the video, or the frame / photo the AI picked.
      let photoUri = before?.photoUri;
      let pick: VideoFrame | undefined;
      const extra: VideoFrame[] = [];
      if (used.video && photoTimeSec != null && video) {
        const still = await stillAt(video.file, photoTimeSec * 1000, video.durationMs);
        if (still) extra.push((pick = still));
      } else if (photoFrame != null) {
        pick = used.frames[photoFrame];
      }
      if (pick) {
        try {
          // With several dishes two may pick the same frame, so the frame is kept (it's cleaned up after).
          // Photos you picked stay with the recipe, so it can be made again: the picture is a copy.
          const keepFrame = current.source === 'Photo' || (!single && !extra.includes(pick));
          const kept = await keepAsPhoto(pick.file, rid, { keepFrame });
          deletePhoto(photoUri); // replace any earlier pick
          photoUri = kept;
        } catch {
          // Keep the previous picture.
        }
      }
      deleteQuietly(...extra.map((f) => f.file));
      made.push({
        ...(before ?? {
          id: rid,
          url: latest.url,
          source: latest.source,
          addedAt: latest.addedAt - i, // just after the first in the newest-first list
          caption: latest.caption,
          author: latest.author,
          thumbnailUrl: latest.thumbnailUrl,
        }),
        ...shared,
        transcript: media.transcript ?? latest.transcript,
        id: rid,
        recipe,
        tags,
        photoUri,
        groupId: single ? undefined : i === 0 ? undefined : id,
        groupIndex: single ? undefined : i,
      } as Recipe);
    }
    // Dishes from last time the video no longer gives are removed.
    const gone = others.slice(result.length - 1);
    gone.forEach((r) => deletePhoto(r.photoUri));
    const goneIds = new Set(gone.map((r) => r.id));
    book.set((prev) => {
      const byId = new Map(made.map((m) => [m.id, m]));
      const kept = prev
        .filter((r) => !goneIds.has(r.id))
        .map((r) => (byId.has(r.id) ? { ...r, ...byId.get(r.id)!, progress: undefined } : r));
      const added = made.filter((m) => !prev.some((r) => r.id === m.id));
      if (!added.length) return kept;
      const at = kept.findIndex((r) => r.id === id);
      return [...kept.slice(0, at + 1), ...added, ...kept.slice(at + 1)];
    });
  } catch (e) {
    const msg = e instanceof RecipeError ? e.message : 'Something went wrong making this recipe.';
    const retryable = !(e instanceof RecipeError) || e.retryable;
    const tried = book.get().find((r) => r.id === id)?.attempts;
    book.update(id, { status: 'error', error: msg, progress: undefined, ...afterFailure(tried, retryable, Date.now()) });
  }
}

// Link and/or video file -> AI -> recipe, with no input needed. The caller makes sure the same recipe isn't
// being made twice at once (see useRecipeMaker).
export async function makeRecipeFrom(
  book: Book,
  id: string,
  current: Recipe,
  opts: MakeOptions,
): Promise<void> {
  const { caption, relisten, auto } = opts;
  // Where the recipe comes from: a video (a TikTok / Instagram link and/or a video file), a recipe site's page,
  // or photos you picked.
  const kind = current.source === 'Photo' ? 'photos' : current.source === 'Other' ? 'page' : 'video';
  book.update(id, {
    status: 'processing',
    error: undefined,
    videoNote: undefined,
    progress: kind === 'photos' ? 'Reading your photos…' : kind === 'page' ? 'Reading the page…' : 'Reading the post…',
    ...(caption ? { caption } : {}),
    ...(auto ? {} : { attempts: 0, nextRetryAt: undefined }),
  });

  // Fetched at most once per run, and only when needed: for the caption, or for Instagram's video address.
  let postPromise: Promise<PostInfo | null> | null = null;
  const getPost = () => (postPromise ??= fetchPostInfo(current.url, instagramLogin).catch(() => null));

  let text = caption ?? current.caption;
  let author = current.author;
  if (!text && kind !== 'photos' && isWebLink(current.url)) {
    const post = await getPost();
    if (post) {
      text = post.caption ?? undefined;
      author = post.author ?? author;
      book.update(id, { caption: text, author, thumbnailUrl: post.thumbnailUrl ?? current.thumbnailUrl });
    }
  }

  const ais = await getAIs();
  if (!ais.length) {
    book.update(id, { status: 'needs-key', progress: undefined });
    return;
  }
  const geminiKey = ais.find((a) => a.provider === 'gemini')?.key;

  // Meanwhile, look for the recipe in the creator's comments and linked pages.
  const extrasPromise = (async (): Promise<Extras | undefined> => {
    if (kind === 'photos') return undefined;
    if (kind === 'page') return { creatorComments: [], linkedRecipe: await readRecipePage(current.url) };
    const post = current.source === 'Instagram' ? await getPost() : null;
    return gatherExtras({
      url: current.url,
      source: current.source,
      caption: text,
      comments: post?.creatorComments,
      bioLinks: post?.bioLinks,
    });
  })().catch(() => undefined);

  // The video: one you shared, or one downloaded from the link. Gemini watches it when it can; otherwise the
  // phone listens to it. Without one, a transcript from an earlier try is reused.
  let saved = kind === 'video' ? findSavedVideo(id) : null;
  let slides: VideoFrame[] | null = null;
  let downloadNote: string | undefined;
  if (kind === 'video' && canListen() && needsDownload(current, !!saved, relisten)) {
    const post = current.source === 'Instagram' ? await getPost() : null;
    const got = await downloadForRecipe(
      id,
      current.url,
      (step) => book.update(id, { progress: step }),
      current.source === 'Instagram' ? { url: post?.videoUrl ?? null, note: post?.note } : undefined,
    );
    if (got.kind === 'video') saved = findSavedVideo(id);
    else if (got.kind === 'photos') slides = got.frames;
    else downloadNote = got.note;
  }

  // No video this time: a recipe already made from it is better than one made from the caption alone.
  if (downloadNote && !caption && current.recipe && (current.watched || current.photoPost || current.transcript)) {
    book.update(id, {
      status: 'ready',
      progress: undefined,
      videoNote: downloadNote,
      attempts: undefined,
      nextRetryAt: undefined,
    });
    return;
  }

  const reuse = downloadNote || !(relisten || saved);
  const media: VideoMedia = { transcript: reuse ? current.transcript : undefined, frames: [], photoPost: false };
  if (kind === 'photos') {
    Object.assign(media, { frames: loadPagePhotos(id), photoPost: true });
  } else if (slides) {
    // A slideshow: the recipe is usually written on the pictures, and the sound is just music.
    Object.assign(media, { frames: slides, photoPost: true, transcript: '' });
    book.update(id, {
      transcript: '',
      photoPost: true,
      transcriptNote: 'This is a photo post, so the recipe was read from its photos.',
    });
  } else if (saved && canListen()) {
    try {
      const result = await processVideo(saved, (step) => book.update(id, { progress: step }), { geminiKey });
      Object.assign(media, {
        transcript: result.transcript,
        frames: result.frames,
        gemini: result.gemini,
        video: result.video,
      });
      book.update(id, { transcript: result.transcript, transcriptNote: result.transcriptNote, photoPost: undefined });
    } catch (e) {
      book.update(id, { transcriptNote: listenErrorMessage(e) });
    }
  } else if (saved) {
    book.update(id, { transcriptNote: 'Reading videos needs the installed app (not Expo Go).' });
  } else if (downloadNote) {
    book.update(id, { videoNote: downloadNote, transcriptNote: downloadNote });
  }
  media.extras = await extrasPromise;
  try {
    await finishRecipe(book, id, current, ais, text, author, media);
    // Videos are large: once the recipe is made, only its photo and text are kept. A failed one keeps its video
    // for the next try.
    // Nor is it kept for a recipe deleted while it was being made.
    const gone = !book.get().some((r) => r.url === current.url);
    if (saved && (gone || book.get().find((r) => r.id === id)?.status === 'ready')) deleteSavedVideo(id);
  } finally {
    deleteQuietly(
      ...(kind === 'photos' ? [] : media.frames.map((f) => f.file)),
      ...(media.watchFrames ?? []).map((f) => f.file),
    );
    if (media.gemini && geminiKey) deleteGeminiVideo(geminiKey, media.gemini.name);
  }
}

// The post's link, for a recipe made from a video file alone: credits the creator (from the link's official
// preview) and lets the video be opened again. Every dish from the same video gets it. Returns an error to show.
export async function addPostLink(book: Book, id: string, text: string): Promise<string | null> {
  const url = extractUrl(text);
  if (!url) return 'Paste a full link starting with https://';
  const source = detectSource(url);
  if (source !== 'TikTok' && source !== 'Instagram') return 'Paste the TikTok or Instagram link of the video.';
  const current = book.get().find((r) => r.id === id);
  if (!current) return null;
  const info = await fetchPostInfo(url, instagramLogin).catch(() => null);
  for (const r of groupOf(book.get(), current)) {
    book.update(r.id, {
      url,
      source,
      author: info?.author ?? r.author,
      thumbnailUrl: r.thumbnailUrl ?? info?.thumbnailUrl ?? undefined,
      caption: r.caption ?? info?.caption ?? undefined,
    });
  }
  return null;
}
