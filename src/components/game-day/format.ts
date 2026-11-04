/** 74 → "6′2″" */
export function formatHeight(heightIn: number | null): string | null {
  if (heightIn === null) return null;
  return `${Math.floor(heightIn / 12)}′${heightIn % 12}″`;
}

/** 185 → "185 lb" */
export function formatWeight(weightLb: number | null): string | null {
  return weightLb === null ? null : `${weightLb} lb`;
}
