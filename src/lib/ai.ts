import { accessToken, supabase } from './sync';

export async function callAI(task: 'summary' | 'trend' | 'scan' | 'chat' | 'match', data?: unknown, image?: { mime: string; base64: string }, messages?: { role: 'user' | 'model'; text: string }[]): Promise<string> {
  if (!navigator.onLine) throw new Error('AI needs an internet connection.');
  if (!supabase) throw new Error('Cloud is not set up yet. See the setup guide.');
  const token = await accessToken();
  if (!token) throw new Error('Sign in with Google in Profile to use AI.');
  const r = await fetch('/api/ai', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ task, data, image, messages }),
  });
  const out = await r.json().catch(() => ({ error: `Server error ${r.status}` }));
  if (!r.ok) throw new Error(out.error ?? `Server error ${r.status}`);
  return out.text as string;
}

/** Shrink a photo to max 1600 px JPEG and return base64 (keeps uploads small and fast). */
export async function photoToBase64(file: File): Promise<{ mime: string; base64: string; url: string }> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', 0.85);
  return { mime: 'image/jpeg', base64: url.split(',')[1], url };
}
