/**
 * app.kopees.com shows the landing page to people who aren't signed in (worker/landing.ts).
 * That Worker can't see the session, which belongs to the API's address, so Studio leaves it
 * a note in a cookie. Off unless a build asks for it: a self-hosted Studio has no landing page.
 */
const COOKIE = 'kopees_studio';

function write(value: string, maxAge: number): void {
  if (import.meta.env.VITE_LANDING !== '1') return;
  document.cookie = `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; SameSite=Lax; Secure`;
}

/** From now on this browser's address opens Studio. */
export const skipLanding = (): void => write('1', 31_536_000);

/** Signed out: the address shows the landing page again. */
export const showLandingAgain = (): void => write('', 0);

/** The landing page's links open `/?signin=1` and `/?signup=1`. Once Studio opens, they have done their job. */
export function clearSignInFromUrl(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('signin') && !url.searchParams.has('signup')) return;
  url.searchParams.delete('signin');
  url.searchParams.delete('signup');
  window.history.replaceState(window.history.state, '', url);
}
