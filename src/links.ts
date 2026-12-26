// 'Other': any other web page (usually a recipe site). 'Photo': photos of a recipe picked from the phone.
// 'Video': a video file shared to the app (e.g. saved from TikTok first) with no link.
export type Source = 'TikTok' | 'Instagram' | 'Other' | 'Photo' | 'Video';

// Recipes made from a video: a TikTok or Instagram link, or a video file.
export function isVideoSource(source: Source): boolean {
  return source === 'TikTok' || source === 'Instagram' || source === 'Video';
}

// How a source is named on screen.
export function sourceLabel(source: Source): string {
  return source === 'Other' ? 'Website' : source;
}

// Recipes from photos have no web link; this stands in for one, so "already in your book" still works.
export function photoLink(id: string): string {
  return `photo:${id}`;
}

// The same for a video file shared with no link.
export function videoLink(id: string): string {
  return `video:${id}`;
}

// A real web address (not a stand-in for photos or a video file).
export function isWebLink(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

export function detectSource(url: string): Source {
  if (/tiktok\.com/i.test(url)) return 'TikTok';
  if (/instagram\.com/i.test(url)) return 'Instagram';
  return 'Other';
}

// Shared text from TikTok/Instagram often wraps the link in a sentence,
// e.g. "Check out this video! https://vm.tiktok.com/ZM123/". Pull out the first link.
export function extractUrl(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s<>"']+/i);
  return match ? match[0].replace(/[).,!?]+$/, '') : null;
}
