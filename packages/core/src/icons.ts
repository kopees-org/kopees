import type { VectorIconName } from './schema.js';

/** The built-in icon most like a listed one, from its name. SDKs from before `iconUrl` show that one. */
const LIKE: ReadonlyArray<readonly [RegExp, VectorIconName]> = [
  [/\b(heart|favou?rite)\b/, 'heart'],
  [/\b(bell|notifications?)\b/, 'bell'],
  [/\bsparkles?\b/, 'sparkles'],
  [/\bstar\b/, 'star'],
  [/\b(shield|verified user)\b/, 'shield'],
  [/\b(un)?lock(ed)?\b/, 'lock'],
  [/\b(settings?|gear)\b/, 'settings'],
  [/\b(help|question)\b/, 'help'],
  [/\binfo\b/, 'info'],
  [/\b(users?|person|people|group)\b/, 'user'],
  [/\b(home|house)\b/, 'home'],
  [/\b(bolt|lightning|zap|flash)\b/, 'bolt'],
  [/\b(fire|flame)\b/, 'flame'],
  [/\b(globe|world|language)\b/, 'globe'],
  [/\b(eye|visibility)\b/, 'eye'],
  [/\bshare\b/, 'share'],
  [/\b(sun|sunny|light mode)\b/, 'sun'],
  [/\b(moon|dark mode|bedtime)\b/, 'moon'],
  [/\b(skip|skip next|fast forward)\b/, 'skip_forward'],
  [/\b(chevron|caret) right\b/, 'chevron_right'],
  [/\b(chevron|caret) left\b/, 'chevron_left'],
  [/\barrow (right|forward)\b/, 'arrow_right'],
  [/\barrow (left|back)\b/, 'arrow_left'],
  [/\b(check|checkmark|tick)\b/, 'check'],
  [/^(x|close|cancel)\b/, 'close'],
];

export function builtInLike(name: string): VectorIconName | undefined {
  const words = name.toLowerCase().replace(/[-_]+/g, ' ');
  return LIKE.find(([pattern]) => pattern.test(words))?.[1];
}
