// Reading Instagram posts, with and without your login.
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { fetchPostInfo } from '../fetchPost';
import { InstagramLoginError, parseInstagramMediaInfo } from '../instagramPage';

describe('an expired Instagram login', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('is recognised in the answer from Instagram', () => {
    expect(() => parseInstagramMediaInfo(401, '{"message":"login_required"}')).toThrow(InstagramLoginError);
  });

  it('keeps what the public page gave, and says why the video is missing', async () => {
    const html = '<div class="Caption"><a class="CaptionUsername">chef</a><br/>Garlic pasta<div class="CaptionComments">';
    global.fetch = jest.fn(async () => new Response(html, { status: 200 })) as unknown as typeof fetch;
    const post = await fetchPostInfo('https://www.instagram.com/reel/ABC123/', {
      connected: async () => true,
      fetch: async () => {
        throw new InstagramLoginError('Your Instagram login has expired. Connect Instagram again in Settings.');
      },
    });
    expect(post.caption).toContain('Garlic pasta');
    expect(post.note).toBe('Your Instagram login has expired. Connect Instagram again in Settings.');
  });
});
