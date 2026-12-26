// Where Android's back button goes from each screen.
import { describe, expect, it } from '@jest/globals';
import { backTarget } from '../navigation';

describe("Android's back button", () => {
  it('goes back to where the screen was opened from', () => {
    expect(backTarget({ name: 'recipe', id: 'a', back: { name: 'plan' } })).toEqual({ name: 'plan' });
    expect(backTarget({ name: 'recipe', id: 'a' })).toEqual({ name: 'list' });
    expect(backTarget({ name: 'settings' })).toEqual({ name: 'list' });
    expect(backTarget({ name: 'instagram', back: { name: 'settings' } })).toEqual({ name: 'settings' });
  });

  it('is left to the list, cook mode and the editor', () => {
    expect(backTarget({ name: 'list' })).toBeNull();
    expect(backTarget({ name: 'cook', id: 'a' })).toBeNull();
    expect(backTarget({ name: 'edit', id: 'a' })).toBeNull();
  });
});
