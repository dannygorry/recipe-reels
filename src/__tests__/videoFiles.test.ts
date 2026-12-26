// Recipes from shared video files and links read only through official link previews (oEmbed).
import { describe, expect, it } from '@jest/globals';
import { readBackup } from '../backup';
import { sortShares } from '../import/shares';
import { isVideoSource, isWebLink, sourceLabel, videoLink } from '../links';
import { videoType } from '../videoType';

const bytes = (...parts: (string | number[])[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((ch) => ch.charCodeAt(0)) : p)));

describe('video files', () => {
  it('recognises MP4, MOV, 3GP and WebM from their first bytes', () => {
    expect(videoType(bytes([0, 0, 0, 24], 'ftypisom', [0, 0, 0, 0]))).toEqual({ mimeType: 'video/mp4', ext: 'mp4' });
    expect(videoType(bytes([0, 0, 0, 20], 'ftypqt  ', [0, 0, 0, 0]))).toEqual({ mimeType: 'video/quicktime', ext: 'mov' });
    expect(videoType(bytes([0, 0, 0, 20], 'ftyp3gp4', [0, 0, 0, 0]))).toEqual({ mimeType: 'video/3gpp', ext: '3gp' });
    expect(videoType(bytes([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0]))).toEqual({ mimeType: 'video/webm', ext: 'webm' });
  });

  it('refuses files that are not videos', () => {
    expect(videoType(bytes([0xff, 0xd8, 0xff, 0xe0], 'JFIF\0\0\0\0'))).toBeNull(); // a JPEG
    expect(videoType(bytes('hello'))).toBeNull();
    expect(videoType(new Uint8Array())).toBeNull();
  });

  it('gives video files their own source and a stand-in link', () => {
    expect(videoLink('123')).toBe('video:123');
    expect(isWebLink(videoLink('123'))).toBe(false);
    expect(isWebLink('photo:1')).toBe(false);
    expect(isWebLink('https://www.tiktok.com/@a/video/1')).toBe(true);
    expect(sourceLabel('Video')).toBe('Video');
    expect(['TikTok', 'Instagram', 'Video'].every((s) => isVideoSource(s as never))).toBe(true);
    expect(isVideoSource('Other')).toBe(false);
    expect(isVideoSource('Photo')).toBe(false);
  });

  it('keeps video recipes in backups', () => {
    const r = {
      id: 'v1',
      url: 'video:v1',
      source: 'Video',
      addedAt: 1,
      status: 'ready',
      recipe: { title: 'Pasta', ingredients: ['pasta'], steps: ['Boil'], servings: null, totalTime: null, notes: null },
    };
    const backup = readBackup(JSON.stringify({ app: 'recipe-maker', version: 1, recipes: [r] }));
    expect(backup.recipes.map((x) => x.source)).toEqual(['Video']);
  });
});

describe('things shared to the app', () => {
  it('picks out a video file, with the post link shared alongside it', () => {
    const shared = sortShares([
      { value: 'Look at this https://vm.tiktok.com/ZM123/', shareType: 'text' },
      { value: 'content://x', shareType: 'video', contentUri: 'file:///cache/v.mp4', contentType: 'video', contentMimeType: 'video/mp4' },
    ]);
    expect(shared).toEqual({ link: 'https://vm.tiktok.com/ZM123/', videos: ['file:///cache/v.mp4'], images: [] });
  });

  it('picks out photos, using the mime type when the type is generic', () => {
    const shared = sortShares([
      { value: 'content://a', contentUri: 'file:///cache/a.jpg', contentType: 'file', contentMimeType: 'image/jpeg' },
      { value: 'content://b', contentUri: 'file:///cache/b.png', contentType: 'image' },
    ]);
    expect(shared.images).toEqual(['file:///cache/a.jpg', 'file:///cache/b.png']);
    expect(shared.videos).toEqual([]);
  });

  it('finds a link in shared text, and nothing in text without one', () => {
    expect(sortShares([{ value: 'https://www.bbcgoodfood.com/recipes/lasagne', shareType: 'url' }]).link).toBe(
      'https://www.bbcgoodfood.com/recipes/lasagne',
    );
    expect(sortShares([{ value: 'just some words', shareType: 'text' }])).toEqual({ link: null, videos: [], images: [] });
  });

  it('uses unresolved video payloads when resolving gave no file address', () => {
    expect(sortShares([{ value: 'file:///cache/v.mp4', shareType: 'video', mimeType: 'video/mp4' }]).videos).toEqual([
      'file:///cache/v.mp4',
    ]);
  });
});
