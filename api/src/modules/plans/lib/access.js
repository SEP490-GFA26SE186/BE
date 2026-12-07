// Quyen tai khoan theo hang (2026-12-07): Mien phi / Gia dinh. Gia dinh = da mua goi credit co phi it nhat
// mot lan (users.family_unlocked_at), mo vinh vien. Gioi han doc tu platform_settings limits.*. Ham thuan.
import { SETTINGS_REGISTRY } from '../../admin/lib/settingsRegistry.js';

export const LIMIT_KEYS = {
  freeMaxChildren: 'limits.free_max_children',
  freeMaxCharacters: 'limits.free_max_characters',
  familyMaxChildren: 'limits.family_max_children',
  familyMaxCharacters: 'limits.family_max_characters',
};

/** rows [{ key, value }] -> gioi han; thieu / sai -> mac dinh cua registry. */
export function parseLimits(rows = []) {
  const map = new Map(rows.map((r) => [r.key, Number(r.value)]));
  return Object.fromEntries(
    Object.entries(LIMIT_KEYS).map(([name, key]) => {
      const v = map.get(key);
      return [name, Number.isInteger(v) && v > 0 ? v : SETTINGS_REGISTRY[key].default];
    }),
  );
}

/** Quyen cua mot tai khoan. `familyUnlockedAt`: Date | null. */
export function accessFor(familyUnlockedAt, limits) {
  const family = Boolean(familyUnlockedAt);
  return {
    tier: family ? 'family' : 'free',
    familyUnlockedAt: familyUnlockedAt ?? null,
    maxChildren: family ? limits.familyMaxChildren : limits.freeMaxChildren,
    maxCharacters: family ? limits.familyMaxCharacters : limits.freeMaxCharacters,
    canSell: family,
  };
}
