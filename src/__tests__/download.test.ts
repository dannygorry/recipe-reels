// Downloading a post's video from its link, so it is read like a video you shared.
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { downloadForRecipe, needsDownload } from '../import/download';
import { saveVideo, VideoFileError } from '../import/savedVideo';
import { deleteQuietly } from '../listen';
import type { Recipe } from '../storage';
import { downloadVideo, findMedia, VideoError } from '../video';

jest.mock('../video', () => {
  class VideoError extends Error {}
  return { VideoError, findMedia: jest.fn(), downloadVideo: jest.fn(), downloadPhotos: jest.fn() };
});
jest.mock('../import/savedVideo', () => {
  class VideoFileError extends Error {}
  return { VideoFileError, saveVideo: jest.fn() };
});
jest.mock('../listen', () => ({ deleteQuietly: jest.fn() }));

const recipe = (over: Partial<Recipe> = {}): Recipe => ({
  id: 'r',
  url: 'https://www.tiktok.com/@a/video/1',
  source: 'TikTok',
  addedAt: 1,
  ...over,
});

describe('when a video is downloaded', () => {
  it('is for a TikTok or Instagram link whose video is still needed', () => {
    expect(needsDownload(recipe(), false)).toBe(true);
    expect(needsDownload(recipe({ source: 'Instagram' }), false)).toBe(true);
    expect(needsDownload(recipe(), true)).toBe(false);
    for (const source of ['Photo', 'Other', 'Video'] as const) expect(needsDownload(recipe({ source }), false)).toBe(false);
  });

  it('reuses what the phone heard, unless asked to get the video again', () => {
    expect(needsDownload(recipe({ transcript: 'mix it' }), false)).toBe(false);
    expect(needsDownload(recipe({ transcript: 'mix it' }), false, true)).toBe(true);
    expect(needsDownload(recipe({ transcript: 'mix it', watched: true }), false)).toBe(true);
    expect(needsDownload(recipe({ transcript: '', photoPost: true }), false)).toBe(true);
  });
});

describe('downloading for a recipe', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(findMedia).mockResolvedValue({ kind: 'video', url: 'v', referer: 'r' });
    jest.mocked(downloadVideo).mockResolvedValue({ uri: 'file:///video-1.mp4' } as never);
    jest.mocked(saveVideo).mockResolvedValue(undefined);
  });

  it('keeps the video with the recipe', async () => {
    expect(await downloadForRecipe('r', 'u', () => {})).toEqual({ kind: 'video' });
    expect(saveVideo).toHaveBeenCalledWith('r', { uri: 'file:///video-1.mp4' } as never);
    expect(deleteQuietly).toHaveBeenCalledWith({ uri: 'file:///video-1.mp4' } as never);
  });

  it('says why when there is no video, without failing the recipe', async () => {
    jest.mocked(findMedia).mockRejectedValue(new VideoError("Couldn't find the video."));
    expect(await downloadForRecipe('r', 'u', () => {})).toEqual({ kind: 'none', note: "Couldn't find the video." });
  });

  it("drops a download that is too large or isn't a video", async () => {
    jest.mocked(saveVideo).mockRejectedValue(new VideoFileError('That video is too large. Use one under 150 MB.'));
    expect(await downloadForRecipe('r', 'u', () => {})).toEqual({
      kind: 'none',
      note: 'That video is too large. Use one under 150 MB.',
    });
    expect(deleteQuietly).toHaveBeenCalledWith({ uri: 'file:///video-1.mp4' } as never);
  });
});
