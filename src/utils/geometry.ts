import type { CharacterMeta, NormalizedHitbox, PixelRect, SpawnAnchor } from '../types/game';

/**
 * Computes master-image pixel rectangle for a character sprite anchored at (x, y) bottom-center.
 */
export function computeSpriteRect(
  anchor: SpawnAnchor,
  meta: CharacterMeta,
  spriteAspect: number
): PixelRect {
  const height = meta.baseHeightPx * anchor.scale;
  const width = height * spriteAspect;
  return {
    x: anchor.x - width / 2,
    y: anchor.y - height,
    width,
    height,
  };
}

/**
 * Maps a normalized 0..1 hitbox into master-image pixel coordinates.
 */
export function computeHitboxRect(spriteRect: PixelRect, hitbox: NormalizedHitbox): PixelRect {
  return {
    x: spriteRect.x + spriteRect.width * hitbox.x,
    y: spriteRect.y + spriteRect.height * hitbox.y,
    width: spriteRect.width * hitbox.w,
    height: spriteRect.height * hitbox.h,
  };
}

/**
 * Deterministic point-in-box check with screen-space forgiveness padding converted to image pixels.
 */
export function isPointInTarget(
  pointX: number,
  pointY: number,
  hitboxRect: PixelRect,
  extraPadImgPx: number
): boolean {
  return (
    pointX >= hitboxRect.x - extraPadImgPx &&
    pointX <= hitboxRect.x + hitboxRect.width + extraPadImgPx &&
    pointY >= hitboxRect.y - extraPadImgPx &&
    pointY <= hitboxRect.y + hitboxRect.height + extraPadImgPx
  );
}

export function formatElapsedMs(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalTenths = Math.floor(clamped / 100);
  const tenths = totalTenths % 10;
  const totalSec = Math.floor(totalTenths / 10);
  const sec = totalSec % 60;
  const min = Math.floor(totalSec / 60);
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${tenths}`;
}
