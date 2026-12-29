export function getInitials(name?: string | null): string {
  const clean = (name ?? '').trim();
  if (!clean) return 'AV';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
