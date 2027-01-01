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
const CLOWN_META_URL = `${BASE}assets/characters/clown_balloon/meta.json`;
const BEST_TIME_KEY = 'ftc_best_map_04';
const SCREEN_HIT_PADDING_PX = 12;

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
  // Diameter = 10x (1000%) of the clown's max dimension -> radius = 5x
  const radius = Math.max(spriteRect.width, spriteRect.height) * 5;
  const targetCx = spriteRect.x + spriteRect.width / 2;
  const targetCy = spriteRect.y + spriteRect.height / 2;
  // Offset center randomly within +/-30% of radius so clown is not dead-center
  const angle = Math.random() * Math.PI * 2;
  const dist = radius * (0.15 + Math.random() * 0.25);
  const cx = Math.min(MAP_WIDTH - radius * 0.4, Math.max(radius * 0.4, targetCx + Math.cos(angle) * dist));
  const cy = Math.min(MAP_HEIGHT - radius * 0.4, Math.max(radius * 0.4, targetCy + Math.sin(angle) * dist));
  return { cx, cy, radius };
}

export function App() {
  const viewerRef = useRef<MapViewerHandle | null>(null);
  const lastAnchorIdRef = useRef<string | null>(null);
  const startTimeRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const missSeqRef = useRef<number>(0);

  const [anchorsData, setAnchorsData] = useState<MapAnchorsFile | null>(null);
  const [characterMeta, setCharacterMeta] = useState<CharacterMeta | null>(null);
  const [spriteAspect, setSpriteAspect] = useState<number>(260 / 384);

  const [phase, setPhase] = useState<GamePhase>('idle');
  const [activeTarget, setActiveTarget] = useState<ActiveTarget | null>(null);
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [misclicks, setMisclicks] = useState<number>(0);
  const [bestMs, setBestMs] = useState<number | null>(() => readBestTime());
  const [missPulse, setMissPulse] = useState<MissPulse | null>(null);
  const [roundHintCircle, setRoundHintCircle] = useState<HintCircle | null>(null);
  const [showHint, setShowHint] = useState<boolean>(false);
  const [previewOpen, setPreviewOpen] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;

    async function loadAssets() {
      const [anchorsRes, metaRes] = await Promise.all([
        fetch(ANCHORS_URL),
        fetch(CLOWN_META_URL),
      ]);
      if (!anchorsRes.ok || !metaRes.ok) return;
      const anchorsJson = (await anchorsRes.json()) as MapAnchorsFile;
      const rawMeta = (await metaRes.json()) as CharacterMeta;
      const metaJson: CharacterMeta = {
        ...rawMeta,
        avatar: resolveAssetUrl(rawMeta.avatar),
        poses: rawMeta.poses.map((p) => ({
          ...p,
          src: resolveAssetUrl(p.src),
        })),
      };
      if (cancelled) return;

      setAnchorsData(anchorsJson);
      setCharacterMeta(metaJson);

      const firstPose = metaJson.poses[0];
      if (firstPose) {
        const probe = new Image();
        probe.onload = () => {
          if (!cancelled && probe.naturalHeight > 0) {
            setSpriteAspect(probe.naturalWidth / probe.naturalHeight);
          }
        };
        probe.src = firstPose.src;
      }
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
    if (!anchorsData || !characterMeta || anchorsData.anchors.length === 0) return;
    const pose = characterMeta.poses[0];
    if (!pose) return;

    const pool = anchorsData.anchors.filter(
      (a) =>
        a.id !== lastAnchorIdRef.current &&
        (!a.allowedPoses || a.allowedPoses.includes(pose.id))
    );
    const candidates = pool.length > 0 ? pool : anchorsData.anchors;
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    lastAnchorIdRef.current = chosen.id;

    const spriteRect = computeSpriteRect(chosen, characterMeta, spriteAspect);
    const hitboxRect = computeHitboxRect(spriteRect, pose.hitbox);
    const nextTarget: ActiveTarget = {
      character: characterMeta,
      pose,
      anchor: chosen,
      spriteRect,
      hitboxRect,
      found: false,
    };

    setActiveTarget(nextTarget);
    setRoundHintCircle(createHintCircle(nextTarget));
    setMisclicks(0);
    setMissPulse(null);
    setShowHint(false);
    setPreviewOpen(false);
    setPhase('hunting');
    viewerRef.current?.fitMap();
    startTimer();
  }, [anchorsData, characterMeta, spriteAspect, startTimer]);

  const handleMapClick = useCallback(
    (imgPoint: ImageCoords, screenPxPerImgPx: number) => {
      setPreviewOpen(false);
      if (phase !== 'hunting' || !activeTarget || activeTarget.found) return;

      const extraPadImgPx = SCREEN_HIT_PADDING_PX / Math.max(screenPxPerImgPx, 0.05);
      const isHit = isPointInTarget(
        imgPoint.x,
        imgPoint.y,
        activeTarget.hitboxRect,
        extraPadImgPx
      );

      if (isHit) {
        const finalMs =
          startTimeRef.current !== null ? performance.now() - startTimeRef.current : elapsedMs;
        stopTimer();
        startTimeRef.current = null;
        setElapsedMs(finalMs);
        setActiveTarget((prev) => (prev ? { ...prev, found: true } : null));
        setShowHint(false);
        setPhase('found');
        playFoundChime();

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
      } else {
        setMisclicks((prev) => prev + 1);
        missSeqRef.current += 1;
        setMissPulse({ id: missSeqRef.current, x: imgPoint.x, y: imgPoint.y });
        playMissTick();
      }
    },
    [phase, activeTarget, elapsedMs, stopTimer]
  );

  const readyToHide = Boolean(anchorsData && characterMeta);

  return (
    <main className="app-shell">
      <div className="hud-dock">
        <header className="hud-bar">
          <button
            type="button"
            className={`hud-target-pill ${previewOpen ? 'is-preview-open' : ''}`}
            aria-label="Balloon Clown target preview"
            aria-expanded={previewOpen}
            onClick={() => setPreviewOpen((prev) => !prev)}
          >
            {characterMeta && (
              <img
                src={characterMeta.avatar}
                alt={characterMeta.displayName}
                className="target-avatar"
                draggable={false}
              />
            )}
            <span className="target-meta">
              <span className="target-name">Balloon Clown</span>
              <span className={`target-status is-${phase}`}>
                {phase === 'idle' && 'Press Hide'}
                {phase === 'hunting' && 'Find the clown!'}
                {phase === 'found' && 'Found!'}
              </span>
            </span>
            {characterMeta?.poses[0] && (
              <span className="target-hover-preview" aria-hidden="true">
                <img src={characterMeta.poses[0].src} alt="" draggable={false} />
                <span>Look for this clown</span>
              </span>
            )}
          </button>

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
              disabled={!activeTarget || phase !== 'hunting'}
              onClick={() => setShowHint((prev) => !prev)}
              aria-pressed={showHint}
            >
              {showHint ? 'Hide Hint' : 'Hint'}
            </button>
          </div>

          <div className="hud-telemetry" aria-live="polite">
            <FlipClock elapsedMs={elapsedMs} />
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
        activeTarget={activeTarget}
        hintCircle={showHint ? roundHintCircle : null}
        missPulse={missPulse}
        onMapClick={handleMapClick}
      />

      {phase === 'found' && (
        <section className="victory-card" role="status" aria-live="assertive">
          <h2 className="victory-title">Found the Clown!</h2>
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

      <div className="hud-hint">
        {phase === 'idle' && 'Tap or click Hide to start'}
        {phase === 'hunting' && !showHint && 'Pinch or scroll to zoom · Drag to pan · Tap the clown'}
        {phase === 'hunting' && showHint && 'Hint active: search inside the highlighted zone!'}
        {phase === 'found' && 'Nice catch! Press Hide Again for a new spot'}
      </div>
    </main>
  );
}

export default App;
