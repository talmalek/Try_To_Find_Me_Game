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
  activeTarget: ActiveTarget | null;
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
      activeTarget,
      hintCircle,
      missPulse,
      onMapClick,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const viewerRef = useRef<OpenSeadragon.Viewer | null>(null);
    const targetOverlayElRef = useRef<HTMLImageElement | null>(null);
    const foundRingElRef = useRef<HTMLDivElement | null>(null);
    const hintCircleElRef = useRef<HTMLDivElement | null>(null);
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
        targetOverlayElRef.current = null;
        foundRingElRef.current = null;
        hintCircleElRef.current = null;
        missOverlayElRef.current = null;
        viewer.destroy();
        viewerRef.current = null;
      };
    }, [tileSources, mapWidth, mapHeight]);

    // Sync embedded hidden sprite overlay (Layer 1), 1000% Hint zone, and Found ring (Layer 3)
    useEffect(() => {
      const viewer = viewerRef.current;
      if (!viewer) return;

      const syncOverlays = () => {
        if (targetOverlayElRef.current) {
          viewer.removeOverlay(targetOverlayElRef.current);
          targetOverlayElRef.current = null;
        }
        if (foundRingElRef.current) {
          viewer.removeOverlay(foundRingElRef.current);
          foundRingElRef.current = null;
        }
        if (hintCircleElRef.current) {
          viewer.removeOverlay(hintCircleElRef.current);
          hintCircleElRef.current = null;
        }

        if (!activeTarget || !viewer.world.getItemAt(0)) return;

        const { spriteRect, hitboxRect, pose, anchor, found } = activeTarget;

        const img = document.createElement('img');
        img.src = pose.src;
        img.alt = '';
        img.draggable = false;
        img.className = 'embedded-target-sprite';
        const filters: string[] = [];
        if (typeof anchor.brightness === 'number' && anchor.brightness !== 1) {
          filters.push(`brightness(${anchor.brightness})`);
        }
        if (filters.length > 0) {
          img.style.filter = filters.join(' ');
        }
        if (typeof anchor.rotationDeg === 'number' && anchor.rotationDeg !== 0) {
          img.style.transform = `rotate(${anchor.rotationDeg}deg)`;
        }

        const vpRect = viewer.viewport.imageToViewportRectangle(
          spriteRect.x,
          spriteRect.y,
          spriteRect.width,
          spriteRect.height
        );
        viewer.addOverlay({
          element: img,
          location: vpRect,
        });
        targetOverlayElRef.current = img;

        if (hintCircle && !found) {
          const circleEl = document.createElement('div');
          circleEl.className = 'hint-circle-overlay';
          const circleRect = viewer.viewport.imageToViewportRectangle(
            hintCircle.cx - hintCircle.radius,
            hintCircle.cy - hintCircle.radius,
            hintCircle.radius * 2,
            hintCircle.radius * 2
          );
          viewer.addOverlay({
            element: circleEl,
            location: circleRect,
          });
          hintCircleElRef.current = circleEl;
        }

        if (found) {
          const pad = Math.max(hitboxRect.width, hitboxRect.height) * 0.25;
          const cx = hitboxRect.x + hitboxRect.width / 2;
          const cy = hitboxRect.y + hitboxRect.height / 2;
          const size = Math.max(hitboxRect.width, hitboxRect.height) + pad * 2;

          const ring = document.createElement('div');
          ring.className = 'found-ring-overlay';

          const ringRect = viewer.viewport.imageToViewportRectangle(
            cx - size / 2,
            cy - size / 2,
            size,
            size
          );
          viewer.addOverlay({
            element: ring,
            location: ringRect,
          });
          foundRingElRef.current = ring;
        }
      };

      if (viewer.isOpen()) {
        syncOverlays();
      } else {
        viewer.addOnceHandler('open', syncOverlays);
      }

      return () => {
        if (viewer.isOpen()) {
          if (targetOverlayElRef.current) {
            viewer.removeOverlay(targetOverlayElRef.current);
            targetOverlayElRef.current = null;
          }
          if (foundRingElRef.current) {
            viewer.removeOverlay(foundRingElRef.current);
            foundRingElRef.current = null;
          }
          if (hintCircleElRef.current) {
            viewer.removeOverlay(hintCircleElRef.current);
            hintCircleElRef.current = null;
          }
        }
      };
    }, [activeTarget, hintCircle]);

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

      const rect = viewer.viewport.imageToViewportRectangle(
        missPulse.x - sizeImg / 2,
        missPulse.y - sizeImg / 2,
        sizeImg,
        sizeImg
      );
      viewer.addOverlay({
        element: ripple,
        location: rect,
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
