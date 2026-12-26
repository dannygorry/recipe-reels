// Which measurements the cook uses: metric (g, ml, °C), the default, or US (cups, oz, lb, °F). New recipes are
// written in the chosen units; recipes already in the book can be converted from Settings.
// Storage is loaded when first needed, so the logic can be tested outside the app.

export type Units = 'metric' | 'us';

const KEY = 'units:v1';

function storage(): typeof import('@react-native-async-storage/async-storage').default {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded when first needed
  const m = require('@react-native-async-storage/async-storage');
  return m.default ?? m;
}

let units: Units | null = null; // null: not loaded yet
const listeners = new Set<(u: Units) => void>();

export async function loadUnits(): Promise<Units> {
  if (units === null) {
    const v = await storage().getItem(KEY).catch(() => null);
    units = v === 'us' ? 'us' : 'metric';
  }
  return units;
}

// The units in use now (metric until loaded).
export function getUnits(): Units {
  return units ?? 'metric';
}

export async function setUnits(u: Units): Promise<void> {
  units = u;
  await storage().setItem(KEY, u);
  listeners.forEach((fn) => fn(u));
}

export function onUnits(fn: (u: Units) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// The units a saved recipe is written in, or null if it was made before the app chose (older recipes, in whatever
// the creator used). `metric: true` without `units` is from before there was a choice, so metric.
export function recipeUnits(r: { metric?: boolean; units?: Units }): Units | null {
  return r.units ?? (r.metric ? 'metric' : null);
}

export const UNIT_NAMES: Record<Units, string> = { metric: 'Metric (g, ml, °C)', us: 'US (cups, oz, lb, °F)' };

// What the AI is told about units, for writing, converting and swapping.
export function unitRules(u: Units = getUnits()): string {
  return u === 'us' ? US_RULES : METRIC_RULES;
}

const METRIC_RULES = `Units: the cook uses the metric system only. Give every amount in metric: grams (g) and kilograms (kg)
for weights and solid ingredients measured by volume (butter, flour, sugar, rice, cheese and so on, converted to
their weight), millilitres (ml) and litres (l) for liquids, centimetres (cm) for sizes, and degrees Celsius (°C)
for oven and oil temperatures (add "fan" for fan ovens when the creator says so; a conventional oven at X °F is
(X − 32) × 5/9 °C, rounded to the nearest 5). Never use cups, ounces, fluid ounces, pounds, quarts, pints, sticks
of butter, inches or Fahrenheit. Teaspoons (tsp) and tablespoons (tbsp) are fine for small amounts of spices,
sauces, oils and baking powder. Round converted amounts to sensible kitchen numbers (e.g. 1 cup of flour is
about 125 g, 1 cup of sugar about 200 g, 1 cup of liquid 240 ml, 1 stick of butter 115 g, 1 lb 450 g, 1 oz 28 g).
Counted items stay counted ("2 eggs", "1 onion"). Apply the same units in steps, notes and swaps.`;

const US_RULES = `Units: the cook uses US customary measurements only. Give amounts the way an American recipe would: cups
(written as "cup" or "cups", with fractions like ½ and ⅓) for flour, sugar, rice, grated cheese, liquids and other
ingredients usually measured by volume; teaspoons (tsp) and tablespoons (tbsp) for small amounts; ounces (oz) and
pounds (lb) for meat, fish, cheese by the block, pasta and other things bought by weight; fluid ounces (fl oz) or cups
for drinks and stock; sticks or tablespoons for butter (1 stick = 8 tbsp = 113 g); inches for sizes; and degrees
Fahrenheit (°F) for oven and oil temperatures (X °C is X × 9/5 + 32 °F, rounded to the nearest 25 for ovens, and for
a fan oven add about 25 °F to get a conventional oven). Never use grams, kilograms, millilitres, litres, centimetres
or Celsius. Round converted amounts to sensible kitchen numbers (e.g. 125 g flour is about 1 cup, 200 g sugar about
1 cup, 240 ml liquid 1 cup, 450 g 1 lb, 28 g 1 oz, 15 ml 1 tbsp, 5 ml 1 tsp). Counted items stay counted ("2 eggs",
"1 onion"). Apply the same units in steps, notes and swaps.`;
