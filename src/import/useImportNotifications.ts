// A notification while a recipe is being made, so you can see progress from outside the app, and one when it
// finishes while the app is in the background. Tapping either opens the recipe.
// It follows the recipes' status, so the import code doesn't need to know about it.
// On Android the progress notification belongs to a foreground service (src/keepRunning.ts), which keeps the
// app running while you're in another app; otherwise Android would freeze it until you came back.
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { keepRunning, stopKeepingRunning } from '../keepRunning';
import { notifications, prepareNotifications } from '../notify';
import type { Recipe } from '../storage';

const idFor = (recipeId: string) => `import-${recipeId}`;

type Seen = { status: Recipe['status']; progress?: string };

// What to show for a recipe that just stopped being made, or null to show nothing.
export function finishedNotice(r: Recipe): { title: string; body: string } | null {
  const title = r.recipe?.title;
  switch (r.status) {
    case 'ready':
      return { title: 'Recipe ready', body: title ?? 'Your recipe is in your book.' };
    case 'error':
      return { title: "Couldn't make the recipe", body: r.error ?? 'Open it to try again.' };
    case 'needs-caption':
      return { title: 'Recipe needs a hand', body: "The post couldn't be read. Open it to add the caption." };
    case 'needs-key':
      return { title: 'Recipe waiting', body: 'Add an AI key in Settings to make it.' };
    default:
      return null;
  }
}

// The one notification while recipes are being made (the foreground service's), or null when none are.
export function workNotice(recipes: Recipe[]): { title: string; text: string } | null {
  const making = recipes.filter((r) => r.status === 'processing');
  if (!making.length) return null;
  if (making.length === 1) return { title: 'Making a recipe', text: making[0].progress ?? 'Working on it…' };
  return { title: `Making ${making.length} recipes`, text: making[0].progress ?? 'Working on them…' };
}

function show(recipeId: string, channelId: 'imports' | 'recipes', title: string, body: string, ongoing: boolean) {
  const N = notifications();
  if (!N) return;
  prepareNotifications()
    .then((allowed) =>
      allowed
        ? N.scheduleNotificationAsync({
            identifier: idFor(recipeId),
            content: { title, body, sticky: ongoing, autoDismiss: !ongoing, data: { recipeId, ongoing } },
            trigger: { channelId },
          })
        : undefined,
    )
    .catch(() => {});
}

function dismiss(recipeId: string) {
  notifications()
    ?.dismissNotificationAsync(idFor(recipeId))
    .catch(() => {});
}

export function useImportNotifications(recipes: Recipe[], onOpen: (recipeId: string) => void): void {
  const seen = useRef(new Map<string, Seen>());
  // True while the foreground service shows the progress, so no separate notification per recipe.
  const service = useRef(false);
  const lastNotice = useRef('');

  useEffect(() => {
    const notice = workNotice(recipes);
    if (!notice) {
      if (service.current) stopKeepingRunning();
      service.current = false;
      lastNotice.current = '';
      return;
    }
    const key = `${notice.title}\n${notice.text}`;
    if (key === lastNotice.current) return;
    lastNotice.current = key;
    const started = keepRunning(notice.title, notice.text);
    if (started && !service.current) {
      // Progress notifications shown before the service started go; the service's one replaces them.
      for (const r of recipes) if (r.status === 'processing') dismiss(r.id);
    }
    service.current = started;
  }, [recipes]);

  useEffect(() => () => stopKeepingRunning(), []);

  // A progress notification left from when the app was closed while making a recipe: that recipe is no longer
  // being made, so it goes.
  useEffect(() => {
    const N = notifications();
    N?.getPresentedNotificationsAsync()
      .then((shown) =>
        shown
          .filter((n) => n.request.identifier.startsWith('import-') && n.request.content.data?.ongoing === true)
          .forEach((n) => N.dismissNotificationAsync(n.request.identifier)),
      )
      .catch(() => {});
  }, []);

  useEffect(() => {
    const now = new Map<string, Seen>();
    for (const r of recipes) {
      const before = seen.current.get(r.id);
      now.set(r.id, { status: r.status, progress: r.progress });
      if (r.status === 'processing') {
        if (service.current) continue;
        if (before?.status !== 'processing' || before.progress !== r.progress) {
          show(r.id, 'imports', 'Making a recipe', r.progress ?? 'Working on it…', true);
        }
      } else if (before?.status === 'processing') {
        const notice = AppState.currentState === 'active' ? null : finishedNotice(r);
        if (notice) show(r.id, 'recipes', notice.title, notice.body, false);
        else dismiss(r.id);
      }
    }
    // Deleted while being made.
    for (const [id, s] of seen.current) if (!now.has(id) && s.status === 'processing') dismiss(id);
    seen.current = now;
  }, [recipes]);

  useEffect(() => {
    const N = notifications();
    if (!N) return;
    const sub = N.addNotificationResponseReceivedListener((response) => {
      const id = response.notification.request.content.data?.recipeId;
      if (typeof id === 'string') onOpen(id);
    });
    return () => sub.remove();
  }, [onOpen]);
}
