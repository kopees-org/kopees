/** Who the server's admin is (admin/index.ts). */
/** ADMIN_EMAIL as it is compared, or null when there is no admin. */
export const adminEmailFrom = (value: string | undefined): string | null => value?.trim().toLowerCase() || null;

export const isAdmin = (email: string, adminEmail: string | null | undefined): boolean => Boolean(adminEmail) && email.trim().toLowerCase() === adminEmail;
