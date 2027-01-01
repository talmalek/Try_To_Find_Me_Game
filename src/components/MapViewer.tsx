import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import OpenSeadragon from 'openseadragon';
import type { ActiveTarget, HintCircle, MissPulse } from '../types/game';

export interface ImageCoords {
  x: number;
  y: number;
}

export interface MapViewerHandle {
  fitMap: () => void;
  zoomNative: () => void;
}

interface MapViewerProps {
  tileSources: string;
  mapWidth: number;
  mapHeight: number;
  activeTargets: ActiveTarget[];
  hintCircle: HintCircle | null;
  missPulse: MissPulse | null;
  onMapClick: (imgPoint: ImageCoords, screenPxPerImgPx: number) => void;
}

export const MapViewer = forwardRef<MapViewerHandle, MapViewerProps>(
  function MapViewer(
    {
      tileSources,
      mapWidth,
      mapHeight,
      activeTargets,
      hintCircle,
      missPulse,
      onMapClick,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const viewerRef = useRef<OpenSeadragon.Viewer | null>(null);
    const overlaysRef = useRef<HTMLElement[]>([]);
    const missOverlayElRef = useRef<HTMLDivElement | null>(null);
    const onMapClickRef = useRef(onMapClick);
    onMapClickRef.current = onMapClick;

    useImperativeHandle(
      ref,
      () => ({
        fitMap: () => {
          viewerRef.current?.viewport.goHome(false);
        },
        zoomNative: () => {
          const viewer = viewerRef.current;
          if (!viewer) return;
          const targetVpZoom = viewer.viewport.imageToViewportZoom(1);
          viewer.viewport.zoomTo(targetVpZoom, undefined, false);
        },
      }),
      []
    );

    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const viewer = OpenSeadragon({
        element: container,
        tileSources,
        drawer: 'canvas',
        showNavigationControl: false,
        constrainDuringPan: true,
        visibilityRatio: 1.0,
        minZoomImageRatio: 0.9,
        maxZoomPixelRatio: 2.0,
        zoomPerScroll: 1.25,
        animationTime: 0.3,
        springStiffness: 11,
        gestureSettingsMouse: {
          clickToZoom: false,
          dblClickToZoom: false,
          scrollToZoom: true,
          dragToPan: true,
        },
        gestureSettingsTouch: {
          pinchToZoom: true,
          flickEnabled: true,
          dragToPan: true,
        },
      });

      viewerRef.current = viewer;

      viewer.addHandler('canvas-click', (evt) => {
        if (!evt.quick || !viewer.viewport || !viewer.world.getItemAt(0)) return;
        const vpPoint = viewer.viewport.pointFromPixel(evt.position, true);
        const imgPoint = viewer.viewport.viewportToImageCoordinates(vpPoint);
        if (
          imgPoint.x < 0 ||
          imgPoint.x > mapWidth ||
          imgPoint.y < 0 ||
          imgPoint.y > mapHeight
        ) {
          return;
        }
        const screenPxPerImgPx = viewer.viewport.viewportToImageZoom(
          viewer.viewport.getZoom(true)
        );
        onMapClickRef.current(
          { x: imgPoint.x, y: imgPoint.y },
          screenPxPerImgPx
        );
      });

      return () => {
        overlaysRef.current = [];
        missOverlayElRef.current = null;
        viewer.destroy();
        viewerRef.current = null;
      };
    }, [tileSources, mapWidth, mapHeight]);

    // Sync all embedded target sprites, found rings, and active 1000% Hint zone
    useEffect(() => {
      const viewer = viewerRef.current;
      if (!viewer) return;

      const clearOverlays = () => {
        if (viewer.isOpen()) {
          for (const el of overlaysRef.current) {
            viewer.removeOverlay(el);
          }
        }
        overlaysRef.current = [];
      };

      const syncOverlays = () => {
        clearOverlays();
        if (!viewer.world.getItemAt(0)) return;

        const nextOverlays: HTMLElement[] = [];

        for (const target of activeTargets) {
          const { spriteRect, hitboxRect, pose, anchor, found } = target;

          const img = document.createElement('img');
          img.src = pose.src;
          img.alt = '';
          img.draggable = false;
          img.className = 'embedded-target-sprite';
          if (typeof anchor.brightness === 'number' && anchor.brightness !== 1) {
            img.style.filter = `brightness(${anchor.brightness})`;
          }
          if (typeof anchor.rotationDeg === 'number' && anchor.rotationDeg !== 0) {
            img.style.transform = `rotate(${anchor.rotationDeg}deg)`;
          }

          viewer.addOverlay({
            element: img,
            location: viewer.viewport.imageToViewportRectangle(
              spriteRect.x,
              spriteRect.y,
              spriteRect.width,
              spriteRect.height
            ),
          });
          nextOverlays.push(img);

          if (found) {
            const pad = Math.max(hitboxRect.width, hitboxRect.height) * 0.25;
            const cx = hitboxRect.x + hitboxRect.width / 2;
            const cy = hitboxRect.y + hitboxRect.height / 2;
            const size = Math.max(hitboxRect.width, hitboxRect.height) + pad * 2;

            const ring = document.createElement('div');
            ring.className = 'found-ring-overlay';
            viewer.addOverlay({
              element: ring,
              location: viewer.viewport.imageToViewportRectangle(
                cx - size / 2,
                cy - size / 2,
                size,
                size
              ),
            });
            nextOverlays.push(ring);
          }
        }

        if (hintCircle) {
          const circleEl = document.createElement('div');
          circleEl.className = 'hint-circle-overlay';
          viewer.addOverlay({
            element: circleEl,
            location: viewer.viewport.imageToViewportRectangle(
              hintCircle.cx - hintCircle.radius,
              hintCircle.cy - hintCircle.radius,
              hintCircle.radius * 2,
              hintCircle.radius * 2
            ),
          });
          nextOverlays.push(circleEl);
        }

        overlaysRef.current = nextOverlays;
      };

      if (viewer.isOpen()) {
        syncOverlays();
      } else {
        viewer.addOnceHandler('open', syncOverlays);
      }

      return clearOverlays;
    }, [activeTargets, hintCircle]);

    // Subtle expanding ripple on miss clicks
    useEffect(() => {
      const viewer = viewerRef.current;
      if (!missPulse || !viewer || !viewer.isOpen() || !viewer.world.getItemAt(0)) return;

      if (missOverlayElRef.current) {
        viewer.removeOverlay(missOverlayElRef.current);
        missOverlayElRef.current = null;
      }

      const imgZoom = viewer.viewport.viewportToImageZoom(viewer.viewport.getZoom(true));
      const sizeImg = Math.max(40, 64 / Math.max(imgZoom, 0.08));
      const ripple = document.createElement('div');
      ripple.className = 'miss-ripple-overlay';

      viewer.addOverlay({
        element: ripple,
        location: viewer.viewport.imageToViewportRectangle(
          missPulse.x - sizeImg / 2,
          missPulse.y - sizeImg / 2,
          sizeImg,
          sizeImg
        ),
      });
      missOverlayElRef.current = ripple;

      const timer = window.setTimeout(() => {
        if (missOverlayElRef.current === ripple && viewerRef.current) {
          viewerRef.current.removeOverlay(ripple);
          missOverlayElRef.current = null;
        }
      }, 480);

      return () => {
        window.clearTimeout(timer);
      };
    }, [missPulse]);

    return (
      <div
        ref={containerRef}
        className="viewer-canvas"
        onContextMenu={(e) => e.preventDefault()}
        aria-label="Deep Zoom cruise ship hidden object viewport"
      />
    );
  }
);
