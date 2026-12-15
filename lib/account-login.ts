export const STAFF_EMAIL_DOMAIN = "shkelshoes.com";

export function staffEmail(username: string) {
  const value = username.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9._-]{0,62}$/.test(value) ? value + "@" + STAFF_EMAIL_DOMAIN : null;
}
