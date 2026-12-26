// Sorts what another app shared into this one: a link (TikTok, Instagram or a recipe site), a video file (saved
// from TikTok or Instagram first) or photos of a recipe. Plain function, so it can be tested off the phone.
import { extractUrl } from '../links';

// The parts of expo-sharing's payloads this needs (resolved payloads add the file's address and type).
export type SharedItem = {
  value: string;
  shareType?: string;
  mimeType?: string;
  contentUri?: string | null;
  contentType?: string | null;
  contentMimeType?: string | null;
};

export type Shared = { link: string | null; videos: string[]; images: string[] }; // videos, images: file URIs

export function sortShares(items: SharedItem[]): Shared {
  const out: Shared = { link: null, videos: [], images: [] };
  for (const item of items) {
    const mime = (item.contentMimeType ?? item.mimeType ?? '').toLowerCase();
    const type = item.contentType ?? item.shareType;
    const uri = item.contentUri ?? (type === 'video' || type === 'image' ? item.value : null);
    if (uri && (type === 'video' || mime.startsWith('video/'))) out.videos.push(uri);
    else if (uri && (type === 'image' || mime.startsWith('image/'))) out.images.push(uri);
    else if (!out.link) out.link = extractUrl(item.value ?? '');
  }
  return out;
}
