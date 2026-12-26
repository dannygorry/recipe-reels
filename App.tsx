import {
  BarlowCondensed_600SemiBold,
  BarlowCondensed_700Bold,
  BarlowCondensed_800ExtraBold_Italic,
} from '@expo-google-fonts/barlow-condensed';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, useFonts } from '@expo-google-fonts/inter';
import { File } from 'expo-file-system';
import { useIncomingShare } from 'expo-sharing';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorBoundary } from './src/ErrorBoundary';
import { deletePagePhotos, pickRecipePhotos, savePagePhotos } from './src/import/pagePhotos';
import { addPostLink } from './src/import/pipeline';
import { deleteSavedVideo, hasSavedVideo, pickVideo, saveVideo } from './src/import/savedVideo';
import { sortShares } from './src/import/shares';
import { useImportNotifications } from './src/import/useImportNotifications';
import { useRecipeMaker } from './src/import/useRecipeMaker';
import { instagramToRetry } from './src/import/download';
import { InstagramLoginScreen } from './src/instagram';
import { detectSource, extractUrl, photoLink, videoLink } from './src/links';
import { canListen, deletePhoto } from './src/listen';
import { useBackButton, type Screen } from './src/navigation';
import { HiddenPageBridge } from './src/pageBridge';
import { removeRecipe } from './src/mealPlan';
import { convertBook } from './src/migrations';
import { getUnits, loadUnits, recipeUnits } from './src/units';
import { addRecipesToShopping, addToShopping, findSwaps } from './src/recipeActions';
import { CookScreen } from './src/screens/CookScreen';
import { EditRecipeScreen } from './src/screens/EditRecipeScreen';
import { ListScreen } from './src/screens/ListScreen';
import { PlanScreen } from './src/screens/PlanScreen';
import { RecipeScreen } from './src/screens/RecipeScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { ShoppingScreen } from './src/screens/ShoppingScreen';
import { EMPTY_FILTER, normalizeTags, tagCounts, type ListFilter } from './src/search';
import { addOwnItem, itemsLeft } from './src/shopping';
import { groupOf, type Recipe } from './src/storage';
import { useTheme } from './src/theme';
import { useSavedBook } from './src/useSavedBook';

export default function App() {
  const [fontsLoaded] = useFonts({
    BarlowCondensed_600SemiBold,
    BarlowCondensed_700Bold,
    BarlowCondensed_800ExtraBold_Italic,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
  });
  const { c, dark } = useTheme();
  const [screen, setScreen] = useState<Screen>({ name: 'list' });
  const [filter, setFilter] = useState<ListFilter>(EMPTY_FILTER); // kept while viewing a recipe
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const notify = useCallback((text: string, isError: boolean) => setMessage({ text, isError }), []);
  const {
    recipes,
    book,
    loaded,
    loadedRef,
    loadError,
    retryLoad,
    shopping,
    shoppingRef,
    setShopping,
    mealPlan,
    mealPlanRef,
    setMealPlan,
    restore,
  } = useSavedBook(notify);
  const { makeRecipe, retryWaitingForKey } = useRecipeMaker(book, loaded);

  useEffect(() => {
    loadUnits().catch(() => {});
  }, []);
  useBackButton(screen, setScreen);
  const openRecipe = useCallback((id: string) => setScreen({ name: 'recipe', id }), []);
  useImportNotifications(recipes, openRecipe);

  // Messages disappear after a few seconds.
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 3500);
    return () => clearTimeout(t);
  }, [message]);

  // Photos of a recipe, picked in the app or shared to it. Returns true if a recipe was added.
  const addPhotoFiles = useCallback(async (files: File[]): Promise<boolean> => {
    if (!loadedRef.current) {
      notify("Your recipes haven't loaded, so new ones can't be added yet.", true);
      return false;
    }
    if (!files.length) return false;
    const id = `${Date.now()}`;
    try {
      await savePagePhotos(id, files);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Couldn't use those photos.", true);
      return false;
    }
    const recipe: Recipe = { id, url: photoLink(id), source: 'Photo', addedAt: Date.now(), status: 'processing' };
    book.set((prev) => [recipe, ...prev]);
    notify('Added. Making the recipe…', false);
    makeRecipe(id);
    return true;
  }, [book, loadedRef, makeRecipe, notify]);

  const addFromPhotos = useCallback(async (): Promise<boolean> => {
    const files = await pickRecipePhotos().catch(() => null);
    return files?.length ? addPhotoFiles(files) : false;
  }, [addPhotoFiles]);

  // A video file saved from TikTok or Instagram, shared to the app or picked in it. With the post's link (when
  // shared together), the recipe credits the creator. Returns true if a recipe was added.
  const addVideoFile = useCallback(
    async (file: File, link?: string | null): Promise<boolean> => {
      if (!loadedRef.current) {
        notify("Your recipes haven't loaded, so new ones can't be added yet.", true);
        return false;
      }
      const postLink = link && ['TikTok', 'Instagram'].includes(detectSource(link)) ? link : null;
      const existing = postLink ? book.get().find((r) => r.url === postLink) : undefined;
      const id = existing ? (existing.groupId ?? existing.id) : `${Date.now()}`;
      try {
        await saveVideo(id, file);
      } catch (e) {
        notify(e instanceof Error ? e.message : "Couldn't use that video.", true);
        return false;
      }
      if (existing) {
        // The video of a post already in the book: make it again, now watching the video.
        notify('Making it again from the video…', false);
        makeRecipe(id, { relisten: true });
        setScreen({ name: 'recipe', id: existing.id });
        return true;
      }
      const recipe: Recipe = {
        id,
        url: postLink ?? videoLink(id),
        source: postLink ? detectSource(postLink) : 'Video',
        addedAt: Date.now(),
        status: 'processing',
      };
      book.set((prev) => [recipe, ...prev]);
      notify('Added. Making the recipe…', false);
      makeRecipe(id);
      return true;
    },
    [book, loadedRef, makeRecipe, notify],
  );

  // Adds a link and starts making its recipe (from the caption, or the page for a recipe website).
  const addLink = useCallback(
    (url: string) => {
      const now = Date.now();
      const recipe: Recipe = { id: `${now}`, url, source: detectSource(url), addedAt: now, status: 'processing' };
      book.set((prev) => [recipe, ...prev]);
      notify('Added. Making the recipe…', false);
      makeRecipe(recipe.id);
    },
    [book, makeRecipe, notify],
  );

  // Returns true if the text contained a link.
  const addFromText = useCallback(
    (text: string): boolean => {
      if (!loadedRef.current) {
        notify("Your recipes haven't loaded, so new ones can't be added yet.", true);
        return false;
      }
      const url = extractUrl(text);
      if (!url) {
        notify('Paste a full link starting with http(s)://', true);
        return false;
      }
      const existing = book.get().find((r) => r.url === url);
      if (existing) {
        notify('Already in your book.', false);
        setScreen({ name: 'recipe', id: existing.id });
        return true;
      }
      addLink(url);
      return true;
    },
    [book, loadedRef, addLink, notify],
  );

  const addFromVideo = useCallback(async (): Promise<boolean> => {
    const file = await pickVideo().catch(() => null);
    return file ? addVideoFile(file) : false;
  }, [addVideoFile]);

  // Links, videos and photos shared to the app from other apps. Handled once the book has loaded and the shared
  // files are ready. Files are copied before the shared copies are cleared.
  const { sharedPayloads, resolvedSharedPayloads, isResolving, clearSharedPayloads } = useIncomingShare();
  const handledShare = useRef(false);
  useEffect(() => {
    if (!loaded || sharedPayloads.length === 0) {
      handledShare.current = false;
      return;
    }
    if (isResolving || handledShare.current) return;
    handledShare.current = true;
    const shared = sortShares(resolvedSharedPayloads.length ? resolvedSharedPayloads : sharedPayloads);
    (async () => {
      if (shared.videos.length) await addVideoFile(new File(shared.videos[0]), shared.link);
      else if (shared.images.length) await addPhotoFiles(shared.images.map((uri) => new File(uri)));
      else if (shared.link) addFromText(shared.link);
      else notify('That share had no link, video or photos in it.', true);
      clearSharedPayloads();
    })();
  }, [sharedPayloads, resolvedSharedPayloads, isResolving, loaded, addFromText, addVideoFile, addPhotoFiles, clearSharedPayloads, notify]);

  const open = screen.name === 'recipe' ? recipes.find((r) => r.id === screen.id) : undefined;
  const editing = screen.name === 'edit' ? recipes.find((r) => r.id === screen.id && r.recipe) : undefined;
  const cooking = screen.name === 'cook' ? recipes.find((r) => r.id === screen.id && r.recipe) : undefined;
  const toList = () => setScreen({ name: 'list' });

  // After logging in to Instagram, retry the Instagram recipes that couldn't be read.
  const onInstagramDone = (connected: boolean) => {
    if (screen.name === 'instagram') setScreen(screen.back);
    if (!connected) return;
    // One at a time, for the free tier's limits.
    (async () => {
      for (const r of instagramToRetry(book.get())) await makeRecipe(r.id, { relisten: true });
    })();
  };
  const unticked = useMemo(() => itemsLeft(shopping), [shopping]);

  if (!fontsLoaded) return <View style={{ flex: 1, backgroundColor: c.bg }} />;

  return (
    <SafeAreaProvider>
      <KeyboardProvider>
        <ErrorBoundary onReset={toList}>
          {editing ? (
            <EditRecipeScreen
              recipe={editing}
              onCancel={() => setScreen({ name: 'recipe', id: editing.id })}
              onSave={(content) => {
                // Marked metric and with amounts in the steps, so the background passes never rewrite what you typed.
                // Kept in the units it was in (or the cook's, for an older recipe), so converting the book still works.
                book.update(editing.id, {
                  recipe: content,
                  edited: true,
                  metric: true,
                  units: recipeUnits(editing) ?? getUnits(),
                  stepAmounts: true,
                });
                setScreen({ name: 'recipe', id: editing.id });
              }}
            />
          ) : cooking ? (
            <CookScreen
              recipe={cooking}
              scale={cooking.scale ?? 1}
              onClose={() => setScreen({ name: 'recipe', id: cooking.id })}
            />
          ) : screen.name === 'instagram' ? (
            <InstagramLoginScreen onDone={onInstagramDone} />
          ) : screen.name === 'settings' ? (
            <SettingsScreen
              onBack={toList}
              getData={() => ({ recipes: book.get(), shopping: shoppingRef.current, mealPlan: mealPlanRef.current })}
              onRestore={async (...backup) => {
                await restore(...backup);
                retryWaitingForKey(); // recipes in the backup that were waiting
              }}
              onKeySaved={retryWaitingForKey}
              onConnectInstagram={() => setScreen({ name: 'instagram', back: { name: 'settings' } })}
              onConvertUnits={async (units) => {
                notify('Converting your recipes…', false);
                const { converted, failed } = await convertBook(book, units);
                notify(
                  failed
                    ? `Converted ${converted} of ${converted + failed} recipes. Try again later for the rest.`
                    : `Converted ${converted} ${converted === 1 ? 'recipe' : 'recipes'}.`,
                  failed > 0,
                );
              }}
            />
          ) : screen.name === 'plan' ? (
            <PlanScreen
              recipes={recipes}
              plan={mealPlan}
              onChange={setMealPlan}
              onOpenRecipe={(id) => setScreen({ name: 'recipe', id, back: { name: 'plan' } })}
              onAddToShopping={(ids) => addRecipesToShopping(book, () => shoppingRef.current, setShopping, ids)}
              onOpenShopping={() => setScreen({ name: 'shopping' })}
              onBack={toList}
            />
          ) : screen.name === 'shopping' ? (
            <ShoppingScreen
              items={shopping}
              onBack={toList}
              onToggle={(ids, checked) =>
                setShopping(shoppingRef.current.map((i) => (ids.includes(i.id) ? { ...i, checked } : i)))
              }
              onRemove={(ids) => setShopping(shoppingRef.current.filter((i) => !ids.includes(i.id)))}
              onRemoveRecipe={(recipeId) => setShopping(shoppingRef.current.filter((i) => i.recipeId !== recipeId))}
              onAdd={(text) => setShopping(addOwnItem(shoppingRef.current, text))}
              onClear={(onlyTicked) => setShopping(onlyTicked ? shoppingRef.current.filter((i) => !i.checked) : [])}
              onOpenRecipe={(id) => {
                if (book.get().some((r) => r.id === id)) setScreen({ name: 'recipe', id });
              }}
            />
          ) : open ? (
            <RecipeScreen
              key={open.id}
              recipe={open}
              onAddToShopping={async (lines) => {
                const title = open.recipe?.title ?? 'Recipe';
                const result = await addToShopping(() => shoppingRef.current, { id: open.id, title }, lines);
                if (!result) return 0;
                setShopping(result.items);
                return result.added;
              }}
              onOpenShopping={() => setScreen({ name: 'shopping' })}
              onFindSwaps={() => findSwaps(book, open.id)}
              scale={open.scale ?? 1}
              onScaleChange={(scale) => book.update(open.id, { scale })}
              onCook={() => setScreen({ name: 'cook', id: open.id })}
              onEdit={() => setScreen({ name: 'edit', id: open.id })}
              onToggleFavourite={() => book.update(open.id, { favourite: !open.favourite })}
              onRate={(rating) => book.update(open.id, { rating })}
              onAddCooked={(note) => book.update(open.id, { cooked: [note, ...(open.cooked ?? [])] })}
              onRemoveCooked={(at) => book.update(open.id, { cooked: (open.cooked ?? []).filter((n) => n.at !== at) })}
              group={groupOf(recipes, open).map((r) => ({ id: r.id, title: r.recipe?.title ?? 'Recipe' }))}
              onOpenRecipe={(id) => setScreen({ name: 'recipe', id })}
              hasVideo={hasSavedVideo(open.groupId ?? open.id)}
              onAddVideo={async () => {
                const file = await pickVideo().catch(() => null);
                if (!file) return null;
                const head = open.groupId ?? open.id;
                try {
                  await saveVideo(head, file);
                } catch (e) {
                  return e instanceof Error ? e.message : "Couldn't use that video.";
                }
                makeRecipe(head, { relisten: true });
                return null;
              }}
              onAddLink={async (text) => {
                const error = await addPostLink(book, open.id, text);
                // Not made yet (e.g. nothing to read): the post's caption may be enough now.
                const latest = book.get().find((r) => r.id === open.id);
                if (!error && latest && latest.status !== 'ready' && latest.status !== 'processing') makeRecipe(open.id);
                return error;
              }}
              onBack={() => setScreen(screen.name === 'recipe' && screen.back ? screen.back : { name: 'list' })}
              onMakeRecipe={(caption) => makeRecipe(open.id, { caption })}
              onRelisten={() => makeRecipe(open.id, { relisten: true })}
              canListen={canListen()}
              onDelete={() => {
                deletePhoto(open.photoUri);
                book.set((prev) => prev.filter((r) => r.id !== open.id));
                if (Object.values(mealPlanRef.current).some((ids) => ids.includes(open.id))) {
                  setMealPlan(removeRecipe(mealPlanRef.current, open.id));
                }
                // Picked photos and a shared video are kept for every dish made from them, until the last one goes.
                if (!book.get().some((r) => r.url === open.url)) {
                  deletePagePhotos(open.groupId ?? open.id);
                  deleteSavedVideo(open.groupId ?? open.id);
                }
                setScreen({ name: 'list' });
              }}
              onSettings={() => setScreen({ name: 'settings' })}
              onConnectInstagram={() => setScreen({ name: 'instagram', back: { name: 'recipe', id: open.id } })}
              allTags={tagCounts(recipes).map((t) => t.tag)}
              onChangeTags={(tags) => book.update(open.id, { tags: normalizeTags(tags), tagsEdited: true })}
              onTagPress={(tag) => {
                setFilter({ ...EMPTY_FILTER, tags: [tag] });
                setScreen({ name: 'list' });
              }}
            />
          ) : (
            <ListScreen
              recipes={recipes}
              loaded={loaded}
              loadError={loadError}
              onRetryLoad={retryLoad}
              message={message}
              filter={filter}
              onFilterChange={setFilter}
              onAdd={addFromText}
              onAddPhotos={addFromPhotos}
              onAddVideo={addFromVideo}
              onOpen={(id) => {
                setMessage(null);
                setScreen({ name: 'recipe', id });
              }}
              onSettings={() => setScreen({ name: 'settings' })}
              shoppingCount={unticked}
              onShopping={() => setScreen({ name: 'shopping' })}
              onPlan={() => setScreen({ name: 'plan' })}
            />
          )}
        </ErrorBoundary>
        <HiddenPageBridge />
        {/* The recipe page sets its own status bar, to match its photo header. */}
        {!open && !cooking && !editing && <StatusBar style={dark ? 'light' : 'dark'} />}
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}
