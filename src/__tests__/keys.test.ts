// Your own AI keys: which AI is used, and how the app talks to each company directly.
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { chooseFlashModel, convertUnits, RecipeError, withEachAI } from '../ai';
import { statusLabel } from '../recipeStatus';
import { orderAIs } from '../settings';

const recipe = { title: 'Pie', ingredients: ['240 ml milk'], steps: ['Pour.'], notes: null };
const answer = { ingredients: ['1 cup milk'], steps: ['Pour.'], notes: null, swapNames: [] };

describe('which AI writes the recipes', () => {
  it('follows the choice, using the other AI when the chosen one has no key', () => {
    expect(orderAIs('both', 'g', 'c').map((a) => a.provider)).toEqual(['gemini', 'claude']);
    expect(orderAIs('claude', 'g', null)).toEqual([{ provider: 'gemini', key: 'g' }]);
    expect(orderAIs('gemini', null, null)).toEqual([]);
  });

  it('says to add a key when there is none', async () => {
    await expect(withEachAI([], async () => 1)).rejects.toThrow('Add an AI key in Settings first.');
    expect(statusLabel({ id: 'r', url: 'u', source: 'TikTok', addedAt: 1, status: 'needs-key' })).toBe(
      'Add an AI key in Settings first.',
    );
  });

  it('picks the latest Flash model the key can use', () => {
    const m = (name: string) => ({ name: `models/${name}`, supportedGenerationMethods: ['generateContent'] });
    expect(chooseFlashModel([m('gemini-2.5-flash'), m('gemini-3.0-flash'), m('gemini-3.0-pro')])).toBe('gemini-3.0-flash');
    expect(chooseFlashModel([m('gemini-3.0-pro')])).toBeNull();
  });
});

describe('asking Gemini with your key', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });
  const reply = (status: number, body: object) => {
    const fake = jest.fn(async (_url: unknown, _init?: unknown) => new Response(JSON.stringify(body), { status }));
    global.fetch = fake as unknown as typeof fetch;
    return fake;
  };

  it("goes straight to Google with the key, not through a server", async () => {
    const fake = reply(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] });
    const out = await convertUnits({ provider: 'gemini', key: 'my-key' }, recipe, 'us');
    expect(out.ingredients).toEqual(['1 cup milk']);
    const [url, init] = fake.mock.calls[0] as [string, { headers: Record<string, string> }];
    expect(url).toMatch(/^https:\/\/generativelanguage\.googleapis\.com\//);
    expect(init.headers['x-goog-api-key']).toBe('my-key');
    expect(fake).toHaveBeenCalledTimes(1);
  });

  it('reports a busy Gemini as busy, so it is asked again', async () => {
    const fake = reply(503, { error: { status: 'UNAVAILABLE' } });
    jest.useFakeTimers();
    const asked = convertUnits({ provider: 'gemini', key: 'k' }, recipe, 'us').catch((x) => x as RecipeError);
    await jest.advanceTimersByTimeAsync(20_000);
    expect(((await asked) as RecipeError).code).toBe('busy');
    expect(fake).toHaveBeenCalledTimes(3); // once, then after each wait
    jest.useRealTimers();
  });

  it('says when the key is not accepted', async () => {
    reply(400, { error: { message: 'API key not valid. Please pass a valid API key.' } });
    await expect(convertUnits({ provider: 'gemini', key: 'bad' }, recipe, 'us')).rejects.toThrow(
      'Your Gemini API key was not accepted. Check it in Settings.',
    );
  });
});
