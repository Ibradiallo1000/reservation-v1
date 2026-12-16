export function invitationPath(value: string, origin: string): string | null {
  try {
    const url = new URL(value.trim(), origin);
    if (url.origin !== origin || url.username || url.password || url.search || url.hash) return null;
    const match = /^\/accept-invitation\/([A-Za-z0-9_-]+)\/?$/.exec(url.pathname);
    return match ? "/accept-invitation/" + match[1] : null;
  } catch {
    return null;
  }
}
