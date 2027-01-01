import { useCallback, useEffect, useRef, useState } from 'react';
import { FlipClock } from './components/FlipClock';
import { MapViewer, type ImageCoords, type MapViewerHandle } from './components/MapViewer';
import type {
  ActiveTarget,
  CharacterMeta,
  GamePhase,
  HintCircle,
  MapAnchorsFile,
  MissPulse,
  SpawnAnchor,
} from './types/game';
import {
  computeHitboxRect,
  computeSpriteRect,
  formatElapsedMs,
  isPointInTarget,
} from './utils/geometry';
import { playFoundChime, playMissTick } from './utils/sound';

const BASE = import.meta.env.BASE_URL;
const MAP_WIDTH = 8192;
const MAP_HEIGHT = 8192;
const DZI_SOURCE = `${BASE}assets/maps/map_04/scene.dzi`;
const ANCHORS_URL = `${BASE}assets/maps/map_04/anchors.json`;
const CHARACTER_META_URLS = [
  `${BASE}assets/characters/clown_balloon/meta.json`,
  `${BASE}assets/characters/ice_cream_stand/meta.json`,
];
const BEST_TIME_KEY = 'ftc_best_map_04_dual';
const SCREEN_HIT_PADDING_PX = 12;

interface LoadedCharacter {
  meta: CharacterMeta;
  aspect: number;
  scaleMultiplier: number;
}

function resolveAssetUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const clean = path.replace(/^\/+/, '');
  return `${BASE}${clean}`;
}

function readBestTime(): number | null {
  try {
    const raw = window.localStorage.getItem(BEST_TIME_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function createHintCircle(target: ActiveTarget): HintCircle {
  const { spriteRect } = target;
  // Diameter = 10x (1000%) of the target's max dimension -> radius = 5x
  const radius = Math.max(spriteRect.width, spriteRect.height) * 5;
  const targetCx = spriteRect.x + spriteRect.width / 2;
  const targetCy = spriteRect.y + spriteRect.height / 2;
  const angle = Math.random() * Math.PI * 2;
  const dist = radius * (0.15 + Math.random() * 0.25);
  const cx = Math.min(MAP_WIDTH - radius * 0.4, Math.max(radius * 0.4, targetCx + Math.cos(angle) * dist));
  const cy = Math.min(MAP_HEIGHT - radius * 0.4, Math.max(radius * 0.4, targetCy + Math.sin(angle) * dist));
  return { cx, cy, radius };
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function App() {
  const viewerRef = useRef<MapViewerHandle | null>(null);
  const lastAnchorIdsRef = useRef<string[]>([]);
  const startTimeRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const missSeqRef = useRef<number>(0);

  const [anchorsData, setAnchorsData] = useState<MapAnchorsFile | null>(null);
  const [characters, setCharacters] = useState<LoadedCharacter[]>([]);

  const [phase, setPhase] = useState<GamePhase>('idle');
  const [activeTargets, setActiveTargets] = useState<ActiveTarget[]>([]);
  const [hintMap, setHintMap] = useState<Record<string, HintCircle>>({});
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [misclicks, setMisclicks] = useState<number>(0);
  const [bestMs, setBestMs] = useState<number | null>(() => readBestTime());
  const [missPulse, setMissPulse] = useState<MissPulse | null>(null);
  const [showHint, setShowHint] = useState<boolean>(false);
  const [openPreviewId, setOpenPreviewId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadAssets() {
      const [anchorsRes, ...metaResponses] = await Promise.all([
        fetch(ANCHORS_URL),
        ...CHARACTER_META_URLS.map((url) => fetch(url)),
      ]);
      if (!anchorsRes.ok || metaResponses.some((r) => !r.ok)) return;

      const anchorsJson = (await anchorsRes.json()) as MapAnchorsFile;
      const rawMetas = (await Promise.all(
        metaResponses.map((r) => r.json())
      )) as CharacterMeta[];

      const loaded: LoadedCharacter[] = await Promise.all(
        rawMetas.map(async (raw) => {
          const meta: CharacterMeta = {
            ...raw,
            avatar: resolveAssetUrl(raw.avatar),
            poses: raw.poses.map((p) => ({
              ...p,
              src: resolveAssetUrl(p.src),
            })),
          };
          const defaultAspect = meta.id === 'ice_cream_stand' ? 1.0 : 260 / 384;
          const aspect = await new Promise<number>((resolve) => {
            const firstPose = meta.poses[0];
            if (!firstPose) {
              resolve(defaultAspect);
              return;
            }
            const probe = new Image();
            probe.onload = () =>
              resolve(probe.naturalHeight > 0 ? probe.naturalWidth / probe.naturalHeight : defaultAspect);
            probe.onerror = () => resolve(defaultAspect);
            probe.src = firstPose.src;
          });
          return {
            meta,
            aspect,
            // Slightly larger cart scale so the wheeled stand reads naturally beside people
            scaleMultiplier: meta.id === 'ice_cream_stand' ? 1.08 : 1.0,
          };
        })
      );

      if (cancelled) return;
      setAnchorsData(anchorsJson);
      setCharacters(loaded);
    }

    void loadAssets();
    return () => {
      cancelled = true;
    };
  }, []);

  const stopTimer = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => stopTimer, [stopTimer]);

  const startTimer = useCallback(() => {
    stopTimer();
    const t0 = performance.now();
    startTimeRef.current = t0;
    setElapsedMs(0);

    const tick = (now: number) => {
      if (startTimeRef.current === null) return;
      setElapsedMs(now - startTimeRef.current);
      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
  }, [stopTimer]);

  const handleHide = useCallback(() => {
    if (!anchorsData || characters.length === 0 || anchorsData.anchors.length < characters.length) {
      return;
    }

    const freshPool = anchorsData.anchors.filter(
      (a) => !lastAnchorIdsRef.current.includes(a.id)
    );
    const chosenPool = shuffle(
      freshPool.length >= characters.length ? freshPool : anchorsData.anchors
    );
    const usedIds = new Set<string>();
    const nextTargets: ActiveTarget[] = [];
    const nextHintMap: Record<string, HintCircle> = {};

    for (const ch of characters) {
      const pose = ch.meta.poses[0];
      if (!pose) continue;
      const anchor: SpawnAnchor | undefined = chosenPool.find(
        (a) => !usedIds.has(a.id) && (!a.allowedPoses || a.allowedPoses.includes(pose.id))
      );
      if (!anchor) continue;
      usedIds.add(anchor.id);

      const scaledAnchor: SpawnAnchor = {
        ...anchor,
        scale: anchor.scale * ch.scaleMultiplier,
      };
      const spriteRect = computeSpriteRect(scaledAnchor, ch.meta, ch.aspect);
      const hitboxRect = computeHitboxRect(spriteRect, pose.hitbox);
      const target: ActiveTarget = {
        character: ch.meta,
        pose,
        anchor: scaledAnchor,
        spriteRect,
        hitboxRect,
        found: false,
      };
      nextTargets.push(target);
      nextHintMap[ch.meta.id] = createHintCircle(target);
    }

    lastAnchorIdsRef.current = Array.from(usedIds);
    setActiveTargets(nextTargets);
    setHintMap(nextHintMap);
    setMisclicks(0);
    setMissPulse(null);
    setShowHint(false);
    setOpenPreviewId(null);
    setPhase('hunting');
    viewerRef.current?.fitMap();
    startTimer();
  }, [anchorsData, characters, startTimer]);

  const handleMapClick = useCallback(
    (imgPoint: ImageCoords, screenPxPerImgPx: number) => {
      setOpenPreviewId(null);
      if (phase !== 'hunting' || activeTargets.length === 0) return;

      const extraPadImgPx = SCREEN_HIT_PADDING_PX / Math.max(screenPxPerImgPx, 0.05);
      const hitTarget = activeTargets.find(
        (t) =>
          !t.found &&
          isPointInTarget(imgPoint.x, imgPoint.y, t.hitboxRect, extraPadImgPx)
      );

      if (hitTarget) {
        const updated = activeTargets.map((t) =>
          t.character.id === hitTarget.character.id ? { ...t, found: true } : t
        );
        const allFound = updated.every((t) => t.found);
        setActiveTargets(updated);
        playFoundChime();

        if (allFound) {
          const finalMs =
            startTimeRef.current !== null ? performance.now() - startTimeRef.current : elapsedMs;
          stopTimer();
          startTimeRef.current = null;
          setElapsedMs(finalMs);
          setShowHint(false);
          setPhase('found');

          setBestMs((prevBest) => {
            if (prevBest === null || finalMs < prevBest) {
              try {
                window.localStorage.setItem(BEST_TIME_KEY, String(Math.round(finalMs)));
              } catch {
                // ignore storage errors
              }
              return finalMs;
            }
            return prevBest;
          });
        }
      } else {
        setMisclicks((prev) => prev + 1);
        missSeqRef.current += 1;
        setMissPulse({ id: missSeqRef.current, x: imgPoint.x, y: imgPoint.y });
        playMissTick();
      }
    },
    [phase, activeTargets, elapsedMs, stopTimer]
  );

  const readyToHide = Boolean(anchorsData && characters.length >= 2);
  const foundCount = activeTargets.filter((t) => t.found).length;
  const totalCount = characters.length || 2;
  const nextUnfound = activeTargets.find((t) => !t.found) ?? null;
  const activeHintCircle =
    showHint && phase === 'hunting' && nextUnfound
      ? hintMap[nextUnfound.character.id] ?? null
      : null;

  return (
    <main className="app-shell">
      <div className="hud-dock">
        <header className="hud-bar" role="toolbar" aria-label="Game controls">
          <div className="hud-targets-group" role="group" aria-label="Hidden targets">
            {characters.map((ch) => {
              const targetState = activeTargets.find((t) => t.character.id === ch.meta.id);
              const isFound = Boolean(targetState?.found);
              const isOpen = openPreviewId === ch.meta.id;
              return (
                <button
                  key={ch.meta.id}
                  type="button"
                  className={`hud-target-pill ${isFound ? 'is-found-pill' : ''} ${isOpen ? 'is-preview-open' : ''}`}
                  aria-label={`${ch.meta.displayName}${isFound ? ' (found)' : ''} preview`}
                  aria-expanded={isOpen}
                  onClick={() =>
                    setOpenPreviewId((prev) => (prev === ch.meta.id ? null : ch.meta.id))
                  }
                >
                  <img
                    src={ch.meta.avatar}
                    alt={ch.meta.displayName}
                    className="target-avatar"
                    draggable={false}
                  />
                  <span className="target-meta">
                    <span className="target-name">{ch.meta.displayName}</span>
                    <span className={`target-status ${isFound ? 'is-found' : phase === 'hunting' ? 'is-hunting' : ''}`}>
                      {isFound ? 'Found ✓' : phase === 'hunting' ? 'Find me!' : 'Hidden item'}
                    </span>
                  </span>
                  {ch.meta.poses[0] && (
                    <span className="target-hover-preview" aria-hidden="true">
                      <img src={ch.meta.poses[0].src} alt="" draggable={false} />
                      <span>{ch.meta.displayName}</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="hud-actions hud-game-actions">
            <button
              type="button"
              className="hud-btn hud-btn-primary hud-btn-hide"
              disabled={!readyToHide}
              onClick={handleHide}
            >
              {phase === 'idle' ? 'Hide' : 'Hide Again'}
            </button>
            <button
              type="button"
              className={`hud-btn hud-btn-hint ${showHint ? 'is-hint-active' : ''}`}
              disabled={!nextUnfound || phase !== 'hunting'}
              onClick={() => setShowHint((prev) => !prev)}
              aria-pressed={showHint}
            >
              {showHint ? 'Hide Hint' : 'Hint'}
            </button>
          </div>

          <div className="hud-telemetry">
            <FlipClock elapsedMs={elapsedMs} />
            <span className="progress-readout">
              <strong>{foundCount}/{totalCount}</strong>
            </span>
            {bestMs !== null && (
              <span className="best-readout">
                Best: <strong>{formatElapsedMs(bestMs)}</strong>
              </span>
            )}
          </div>

          <div className="hud-actions hud-view-actions">
            <button
              type="button"
              className="hud-btn"
              onClick={() => viewerRef.current?.fitMap()}
            >
              Fit Map
            </button>
            <button
              type="button"
              className="hud-btn"
              onClick={() => viewerRef.current?.zoomNative()}
            >
              1:1 Native
            </button>
          </div>
        </header>
      </div>

      <MapViewer
        ref={viewerRef}
        tileSources={DZI_SOURCE}
        mapWidth={MAP_WIDTH}
        mapHeight={MAP_HEIGHT}
        activeTargets={activeTargets}
        hintCircle={activeHintCircle}
        missPulse={missPulse}
        onMapClick={handleMapClick}
      />

      {phase === 'found' && (
        <section className="victory-card" role="status" aria-live="assertive">
          <h2 className="victory-title">Found Both Items!</h2>
          <div className="victory-stats">
            <div>
              <span>Time</span>
              <strong>{formatElapsedMs(elapsedMs)}</strong>
            </div>
            <div>
              <span>Misclicks</span>
              <strong>{misclicks}</strong>
            </div>
            <div>
              <span>Best</span>
              <strong>{bestMs !== null ? formatElapsedMs(bestMs) : '—'}</strong>
            </div>
          </div>
        </section>
      )}

      <div className="hud-hint" role="status" aria-live="polite">
        {phase === 'idle' && 'Find both the Balloon Clown & Ice Cream Stand — press Hide to start'}
        {phase === 'hunting' && !showHint && `Found ${foundCount}/${totalCount} — search for the remaining item!`}
        {phase === 'hunting' && showHint && nextUnfound && `Hint active for ${nextUnfound.character.displayName}: search inside the circle!`}
        {phase === 'found' && 'Both found! Press Hide Again for a new round'}
      </div>
    </main>
  );
}

export default App;
