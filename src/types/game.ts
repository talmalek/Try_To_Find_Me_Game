export type AnchorZone = 'street' | 'window' | 'rooftop' | 'balcony' | 'crowd';
export type AnchorDifficulty = 'easy' | 'medium' | 'hard';
export type GamePhase = 'idle' | 'hunting' | 'found';

export interface SpawnAnchor {
  id: string;
  x: number;
  y: number;
  scale: number;
  rotationDeg?: number;
  tintHex?: string;
  tintAlpha?: number;
  brightness?: number;
  occlusionMask?: string;
  zone?: AnchorZone;
  difficulty?: AnchorDifficulty;
  allowedPoses?: string[];
}

export interface MapAnchorsFile {
  mapId: string;
  width: number;
  height: number;
  anchors: SpawnAnchor[];
}

export interface NormalizedHitbox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CharacterPose {
  id: string;
  src: string;
  hitbox: NormalizedHitbox;
}

export interface CharacterMeta {
  id: string;
  displayName: string;
  avatar: string;
  baseHeightPx: number;
  poses: CharacterPose[];
}

export interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ActiveTarget {
  character: CharacterMeta;
  pose: CharacterPose;
  anchor: SpawnAnchor;
  spriteRect: PixelRect;
  hitboxRect: PixelRect;
  found: boolean;
}

export interface MissPulse {
  id: number;
  x: number;
  y: number;
}

export interface HintCircle {
  cx: number;
  cy: number;
  radius: number;
}
