// Metric or US measurements: the setting, which recipes need converting, scaling and shopping totals in US units.
/* eslint-disable @typescript-eslint/no-require-imports -- each test re-requires the modules to start the app fresh */
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { recipesToConvert } from '../migrations';
import { scaleIngredient } from '../scale';
import { totalText } from '../shopping';
import { recipeUnits, unitRules } from '../units';

type UnitsModule = typeof import('../units');
let asyncModule: unknown;

function fresh(): UnitsModule {
  jest.resetModules();
  if (!asyncModule) asyncModule = require('@react-native-async-storage/async-storage');
  const keep = asyncModule;
  jest.doMock('@react-native-async-storage/async-storage', () => keep);
  return require('../units');
}

beforeEach(async () => {
  fresh();
  const m = asyncModule as { clear: () => Promise<void>; default?: { clear: () => Promise<void> } };
  await (m.default ?? m).clear();
});

describe('the units setting', () => {
  it('is metric until the cook picks US, and is remembered', async () => {
    const u = fresh();
    expect(u.getUnits()).toBe('metric');
    expect(await u.loadUnits()).toBe('metric');
    const heard: string[] = [];
    u.onUnits((x) => heard.push(x));
    await u.setUnits('us');
    expect(heard).toEqual(['us']);
    expect(u.getUnits()).toBe('us');
    expect(await fresh().loadUnits()).toBe('us');
  });

  it('tells the AI which units to use', () => {
    expect(unitRules('metric')).toMatch(/metric system only/);
    expect(unitRules('metric')).toMatch(/Never use cups/);
    expect(unitRules('us')).toMatch(/US customary/);
    expect(unitRules('us')).toMatch(/Never use grams/);
  });
});

describe('which recipes are in which units', () => {
  it('reads older recipes as metric when they were converted, unknown when not', () => {
    expect(recipeUnits({})).toBeNull();
    expect(recipeUnits({ metric: true })).toBe('metric');
    expect(recipeUnits({ metric: true, units: 'us' })).toBe('us');
  });

  it('lists the ready recipes not yet in the chosen units', () => {
    const recipe = { title: 'x', ingredients: [], steps: [] };
    const book = [
      { id: 'a', status: 'ready', recipe, metric: true },
      { id: 'b', status: 'ready', recipe, metric: true, units: 'us' as const },
      { id: 'c', status: 'ready', recipe },
      { id: 'd', status: 'processing', metric: true },
      { id: 'e', status: 'error' },
    ];
    expect(recipesToConvert(book, 'us').map((r) => r.id)).toEqual(['a', 'c']);
    expect(recipesToConvert(book, 'metric').map((r) => r.id)).toEqual(['b', 'c']);
  });
});

describe('US amounts', () => {
  it('scale ounces, pounds and cups', () => {
    expect(scaleIngredient('8 oz cheddar', 2)).toBe('1 lb cheddar');
    expect(scaleIngredient('6 oz pasta', 0.5)).toBe('3 oz pasta');
    expect(scaleIngredient('1 lb ground beef', 1.5)).toBe('1.5 lb ground beef');
    expect(scaleIngredient('1 lb ground beef', 0.5)).toBe('8 oz ground beef');
    expect(scaleIngredient('1 cup flour', 1.5)).toBe('1½ cups flour');
    expect(scaleIngredient('2 sticks butter', 0.5)).toBe('1 stick butter');
    expect(scaleIngredient('Bake at 350 °F', 2)).toBe('Bake at 350 °F');
  });

  it('show shopping totals in US units when chosen, and metric otherwise', () => {
    expect(totalText([{ amount: 900, unit: 'g' }, { amount: 500, unit: 'g' }], 'metric')).toBe('1.4 kg');
    expect(totalText([{ amount: 900, unit: 'g' }, { amount: 500, unit: 'g' }], 'us')).toBe('3 lb');
    expect(totalText([{ amount: 200, unit: 'g' }], 'us')).toBe('7 oz');
    expect(totalText([{ amount: 8, unit: 'oz' }, { amount: 1, unit: 'lb' }], 'us')).toBe('1½ lb');
    expect(totalText([{ amount: 480, unit: 'ml' }], 'us')).toBe('2 cups');
    expect(totalText([{ amount: 15, unit: 'ml' }], 'us')).toBe('1 tbsp');
    expect(totalText([{ amount: 2, unit: 'cup' }, { amount: 1, unit: 'cups' }], 'us')).toBe('3 cups');
  });
});

describe('joining speech results', () => {
  const { addFinal } = require('../transcript') as typeof import('../transcript');
  it('adds pieces (Android) and replaces growing results (iPhone)', () => {
    const android: string[] = [];
    addFinal(android, 'Add the onions');
    addFinal(android, 'then the garlic');
    expect(android).toEqual(['Add the onions', 'then the garlic']);
    const iphone: string[] = [];
    addFinal(iphone, 'Add the onions');
    addFinal(iphone, 'Add the onions then the garlic');
    expect(iphone).toEqual(['Add the onions then the garlic']);
  });
});
