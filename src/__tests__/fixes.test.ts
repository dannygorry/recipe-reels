// What the whole-branch review found: large or stalled downloads, remaking, deleted recipes, logins and busy AIs.
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { File } from 'expo-file-system';
import { convertUnits, extractRecipe } from '../ai';
import { fetchPostInfo } from '../fetchPost';
import { downloadForRecipe, instagramToRetry, remakeNeedsFile } from '../import/download';
import { makeRecipeFrom, type Book } from '../import/pipeline';
import { deleteSavedVideo, findSavedVideo } from '../import/savedVideo';
import { parseInstagramMediaInfo } from '../instagramPage';
import type { Recipe } from '../storage';
import { downloadVideo } from '../video';

const mockFiles = new Map<string, number>(); // cache file name -> bytes written
jest.mock('expo-file-system', () => {
  class File {
    name: string;
    constructor(...parts: unknown[]) {
      this.name = String(parts[parts.length - 1]);
    }
    get exists() {
      return mockFiles.has(this.name);
    }
    get size() {
      return mockFiles.get(this.name) ?? 0;
    }
    create() {
      mockFiles.set(this.name, 0);
    }
    delete() {
      mockFiles.delete(this.name);
    }
    open() {
      return {
        writeBytes: (b: { byteLength: number }) => mockFiles.set(this.name, this.size + b.byteLength),
        close: () => {},
      };
    }
  }
  return { File, Paths: { cache: 'cache', document: 'doc' }, FileMode: { Truncate: 'wt' }, Directory: class {} };
});
jest.mock('../ai', () => ({
  ...jest.requireActual<typeof import('../ai')>('../ai'),
  extractRecipe: jest.fn(),
}));
jest.mock('../import/download', () => ({
  ...jest.requireActual<typeof import('../import/download')>('../import/download'),
  downloadForRecipe: jest.fn(),
}));
jest.mock('../import/savedVideo', () => ({
  VideoFileError: class extends Error {},
  findSavedVideo: jest.fn(),
  deleteSavedVideo: jest.fn(),
  saveVideo: jest.fn(),
}));
jest.mock('../import/pagePhotos', () => ({ loadPagePhotos: jest.fn(() => []) }));
jest.mock('../listen', () => ({
  canListen: () => true,
  processVideo: jest.fn(async () => ({ transcript: 't', frames: [] })),
  deleteQuietly: jest.fn(),
  deletePhoto: jest.fn(),
}));
jest.mock('../settings', () => ({ getAIs: async () => [{ provider: 'gemini', key: 'k' }] }));
jest.mock('../extras', () => ({ gatherExtras: async () => ({ creatorComments: [] }), readRecipePage: jest.fn() }));
jest.mock('../units', () => ({
  ...jest.requireActual<typeof import('../units')>('../units'),
  loadUnits: async () => 'metric',
}));
jest.mock('../instagram', () => ({ fetchInstagramWithLogin: jest.fn(), isInstagramConnected: async () => false }));
jest.mock('../fetchPost', () => {
  const actual = jest.requireActual<typeof import('../fetchPost')>('../fetchPost');
  return { ...actual, fetchPostInfo: jest.fn(actual.fetchPostInfo) };
});

const realFetch = global.fetch;
afterEach(() => {
  global.fetch = realFetch;
  jest.useRealTimers();
});

const made = { title: 'Pasta', ingredients: ['salt'], steps: ['Cook.'], tags: [], swaps: [], sections: [] };
const recipe = (over: Partial<Recipe> = {}): Recipe => ({
  id: 'r',
  url: 'https://www.tiktok.com/@a/video/1',
  source: 'TikTok',
  addedAt: 1,
  caption: 'Garlic pasta',
  ...over,
});
function bookOf(...recipes: Recipe[]): Book & { list: () => Recipe[] } {
  let list = recipes;
  return {
    get: () => list,
    set: (fn) => void (list = fn(list)),
    update: (id, patch) => void (list = list.map((r) => (r.id === id ? { ...r, ...patch } : r))),
    list: () => list,
  };
}

describe('a video download', () => {
  beforeEach(() => mockFiles.clear());
  const stream = (chunks: number[], headers: Record<string, string> = {}) => {
    let i = 0;
    let signal: AbortSignal | undefined;
    global.fetch = jest.fn(async (_u: unknown, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return {
        ok: true,
        status: 200,
        headers: new Headers(headers),
        body: {
          getReader: () => ({
            read: async () =>
              i < chunks.length ? { done: false, value: { byteLength: chunks[i++] } } : { done: true },
          }),
        },
      };
    }) as unknown as typeof fetch;
    return { aborted: () => !!signal?.aborted, reads: () => i };
  };
  const media = { url: 'https://cdn/v.mp4', referer: 'https://www.tiktok.com/' };
  const MB = 1024 * 1024;

  it('is written to the phone as it arrives', async () => {
    stream([10, 20]);
    const file = await downloadVideo(media);
    expect(file.size).toBe(30);
  });

  it('is cancelled when the site says it is over 150 MB', async () => {
    const s = stream([10], { 'content-length': String(400 * MB) });
    await expect(downloadVideo(media)).rejects.toThrow('too large');
    expect(s.aborted()).toBe(true);
    expect(s.reads()).toBe(0);
    expect(mockFiles.size).toBe(0);
  });

  it('is cancelled as soon as it passes 150 MB, leaving no file', async () => {
    const s = stream([100 * MB, 100 * MB, 100 * MB]);
    await expect(downloadVideo(media)).rejects.toThrow('too large');
    expect(s.aborted()).toBe(true);
    expect(s.reads()).toBe(2);
    expect(mockFiles.size).toBe(0);
  });

  it('gives up if it stalls halfway', async () => {
    jest.useFakeTimers();
    global.fetch = jest.fn(async (_u: unknown, init?: RequestInit) => ({
      ok: true,
      status: 200,
      headers: new Headers(),
      body: {
        getReader: () => ({
          read: () => new Promise((_res, rej) => init!.signal!.addEventListener('abort', () => rej(new Error('aborted')))),
        }),
      },
    })) as unknown as typeof fetch;
    const failed = expect(downloadVideo(media)).rejects.toThrow('download failed');
    await jest.advanceTimersByTimeAsync(3 * 60_000);
    await failed;
    expect(mockFiles.size).toBe(0);
  });
});

describe('making it again', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(findSavedVideo).mockReturnValue(null);
    jest.mocked(extractRecipe).mockResolvedValue([made] as never);
    jest.mocked(downloadForRecipe).mockResolvedValue({ kind: 'none', note: 'Blocked.' });
  });

  it('gets a TikTok or Instagram video from the link, and asks for a file only for a video you added', () => {
    expect(remakeNeedsFile(recipe({ watched: true }), false)).toBe(false);
    expect(remakeNeedsFile(recipe({ source: 'Video', watched: true }), false)).toBe(true);
    expect(remakeNeedsFile(recipe({ source: 'Video', watched: true }), true)).toBe(false);
  });

  it('keeps a recipe made from the video when the download fails, and says why', async () => {
    const before = recipe({ recipe: made as never, watched: true, status: 'ready' });
    const book = bookOf(before);
    await makeRecipeFrom(book, 'r', before, { relisten: true });
    expect(extractRecipe).not.toHaveBeenCalled();
    expect(book.list()[0]).toMatchObject({ status: 'ready', recipe: made, videoNote: 'Blocked.' });
  });

  it('reuses what was heard when there was no recipe yet, and says why', async () => {
    const before = recipe({ transcript: 'boil the pasta', status: 'error' });
    const book = bookOf(before);
    await makeRecipeFrom(book, 'r', before, { relisten: true });
    expect(jest.mocked(extractRecipe).mock.calls[0][1].transcript).toBe('boil the pasta');
    expect(book.list()[0]).toMatchObject({ status: 'ready', videoNote: 'Blocked.' });
  });

  it('forgets a recipe deleted while it was being made, and its video', async () => {
    jest.mocked(downloadForRecipe).mockImplementation(async () => {
      book.set(() => []);
      jest.mocked(findSavedVideo).mockReturnValue({ file: new File('v'), mimeType: 'video/mp4' });
      return { kind: 'video' };
    });
    const before = recipe();
    const book = bookOf(before);
    await makeRecipeFrom(book, 'r', before, {});
    expect(book.list()).toEqual([]);
    expect(deleteSavedVideo).toHaveBeenCalledWith('r');
  });
});

describe('Instagram login', () => {
  it('says to connect again when it has expired', () => {
    expect(() => parseInstagramMediaInfo(401, '{"message":"login_required"}')).toThrow(
      'Your Instagram login has expired. Connect Instagram again in Settings.',
    );
  });

  it("still reads the page's share tags when the login fails and the embed page is empty", async () => {
    global.fetch = jest.fn(async (url: unknown) =>
      String(url).includes('/embed')
        ? new Response('<html></html>')
        : new Response('<meta property="og:title" content="chef on Instagram: &quot;Garlic pasta&quot;">'),
    ) as unknown as typeof fetch;
    const post = await fetchPostInfo('https://www.instagram.com/reel/ABC123/', {
      connected: async () => true,
      fetch: async () => {
        throw new Error('nope');
      },
    });
    expect(post.caption).toContain('Garlic pasta');
  });

  it('retries only recipes you have not edited', () => {
    const insta = (over: Partial<Recipe>) => recipe({ source: 'Instagram', caption: undefined, ...over });
    expect(
      instagramToRetry([
        insta({ id: 'a' }),
        insta({ id: 'b', edited: true }),
        insta({ id: 'c', status: 'processing' }),
        insta({ id: 'd', caption: 'x', transcript: 'y' }),
        insta({ id: 'e', caption: 'x', transcript: 'y', videoNote: 'No video.' }),
        recipe({ id: 'f', caption: undefined }),
      ]).map((r) => r.id),
    ).toEqual(['a', 'e']);
  });
});

describe('a busy Gemini', () => {
  it('is asked again for anything, not only videos', async () => {
    jest.useFakeTimers();
    const answer = { ingredients: ['1 cup milk'], steps: ['Pour.'], notes: null, swapNames: [] };
    const replies = [
      new Response('{}', { status: 503 }),
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] })),
    ];
    global.fetch = jest.fn(async () => replies.shift()!) as unknown as typeof fetch;
    const asked = convertUnits(
      { provider: 'gemini', key: 'k' },
      { title: 'Pie', ingredients: ['240 ml milk'], steps: ['Pour.'], notes: null },
      'us',
    );
    await jest.advanceTimersByTimeAsync(5_000);
    expect((await asked).ingredients).toEqual(['1 cup milk']);
  });
});
