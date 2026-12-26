// Keeps the app running on Android while recipes are being made (a foreground service with the progress
// notification, in modules/keep-running). Without it, Android freezes the app soon after you leave it, and the
// recipe only finishes when you come back. Does nothing on iPhone, in Expo Go and in tests.
import { Platform } from 'react-native';

type KeepRunningModule = { start(title: string, text: string): boolean; stop(): void };

function native(): KeepRunningModule | null {
  if (Platform.OS !== 'android') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded only when needed, on purpose
    return require('../modules/keep-running').KeepRunning ?? null;
  } catch {
    return null;
  }
}

// Shows (or updates) the notification and keeps the app running. False if that isn't possible here,
// e.g. Android doesn't allow starting it while the app is in the background.
export function keepRunning(title: string, text: string): boolean {
  try {
    return native()?.start(title, text) ?? false;
  } catch {
    return false;
  }
}

export function stopKeepingRunning(): void {
  try {
    native()?.stop();
  } catch {
    // Already stopped.
  }
}
