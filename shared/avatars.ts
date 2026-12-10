export const AVATAR_COUNT = 20;

/** FNV-1a over the user id so the same person gets the same avatar on every device. */
export const autoAvatarIndex = (userId: string): number => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < userId.length; i += 1) {
    hash ^= userId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return (hash % AVATAR_COUNT) + 1;
};

export const isAvatarPreset = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= 1 &&
  value <= AVATAR_COUNT;

export const avatarSrcFor = (index: number): string =>
  `/avatars/a${String(index).padStart(2, "0")}.png`;
