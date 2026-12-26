import { requireOptionalNativeModule } from 'expo';

type KeepRunningModule = {
  // Shows the notification and keeps the app running; false if Android didn't allow it.
  start(title: string, text: string): boolean;
  stop(): void;
};

// Null on iPhone, in Expo Go and on the web.
export const KeepRunning = requireOptionalNativeModule<KeepRunningModule>('KeepRunning');
