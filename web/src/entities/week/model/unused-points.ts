/** The whole points of the weekly limit that a member has left of their share. */
export function unusedPoints({ share, used }: { share: number; used: number }) {
  // Rounded as the database does before it decides whether a gift fits: 0.25 - 0.04 is under 0.21.
  const millionths = Math.round((share - used) * 1_000_000);
  return Math.max(0, Math.floor(millionths / 10_000));
}
