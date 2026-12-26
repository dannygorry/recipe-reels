// Recognises video formats from a file's first bytes, so any video shared to the app is sent to the AI with the
// right type, whatever its name. Null for anything that isn't a video the AI and the phone can both read.
export type VideoType = { mimeType: 'video/mp4' | 'video/quicktime' | 'video/3gpp' | 'video/webm'; ext: string };

export function videoType(bytes: Uint8Array): VideoType | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (bytes.length >= 12 && ascii(4, 8) === 'ftyp') {
    const brand = ascii(8, 12);
    if (brand === 'qt  ') return { mimeType: 'video/quicktime', ext: 'mov' };
    if (brand.startsWith('3g')) return { mimeType: 'video/3gpp', ext: '3gp' };
    return { mimeType: 'video/mp4', ext: 'mp4' };
  }
  // Matroska / WebM.
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return { mimeType: 'video/webm', ext: 'webm' };
  return null;
}
