// Joining the speech recognizer's results into one transcript. Plain function, so it can be tested.

// Final results come in pieces on Android (one per stretch of speech) but on iPhone each one may repeat all the
// text so far. A result that starts with the previous one replaces it; anything else is a new piece.
export function addFinal(finals: string[], text: string): void {
  const last = finals[finals.length - 1];
  const clean = (x: string) => x.trim().toLowerCase();
  if (last !== undefined && clean(text).startsWith(clean(last))) finals[finals.length - 1] = text;
  else finals.push(text);
}
