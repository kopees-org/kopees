export const SETTINGS_SECTIONS = {
  account: 'Account',
  general: 'General',
  members: 'Members',
  billing: 'Billing',
  keys: 'API keys',
  usage: 'Usage',
  danger: 'Danger zone',
} as const;

export type SettingsSection = keyof typeof SETTINGS_SECTIONS;

/** Reads `?section=`; anything unknown opens the first section. */
export function toSettingsSection(value: string | null): SettingsSection {
  return value !== null && Object.hasOwn(SETTINGS_SECTIONS, value) ? (value as SettingsSection) : 'account';
}

type Role = 'owner' | 'admin' | 'member';

/** The roles someone can give this member, or none when they can't manage them (the API checks too). */
export function assignableRoles(mine: Role, theirs: Role): Role[] {
  if (mine === 'owner') return ['owner', 'admin', 'member'];
  return mine === 'admin' && theirs !== 'owner' ? ['admin', 'member'] : [];
}
