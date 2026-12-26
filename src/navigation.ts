// Which screen is showing. The app keeps one screen at a time; Android's back button returns to the list.
import { useEffect } from 'react';
import { BackHandler } from 'react-native';

export type Screen =
  | { name: 'list' }
  | { name: 'recipe'; id: string; back?: Screen } // back: where Back goes, if not the list
  | { name: 'plan' }
  | { name: 'settings' }
  | { name: 'shopping' }
  | { name: 'cook'; id: string }
  | { name: 'edit'; id: string }
  | { name: 'instagram'; back: Screen };

// The screen Back goes to, or null when the screen deals with Back itself (or the app should close).
export function backTarget(screen: Screen): Screen | null {
  // Cook mode and the editor ask first, themselves.
  if (screen.name === 'list' || screen.name === 'cook' || screen.name === 'edit') return null;
  return screen.name === 'recipe' || screen.name === 'instagram' ? (screen.back ?? { name: 'list' }) : { name: 'list' };
}

export function useBackButton(screen: Screen, setScreen: (s: Screen) => void): void {
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const target = backTarget(screen);
      if (!target) return false;
      setScreen(target);
      return true;
    });
    return () => sub.remove();
  }, [screen, setScreen]);
}
