import { useEffect, useRef } from 'react';
import Tick, { type TickInstance } from '@pqina/flip';
import '@pqina/flip/dist/flip.min.css';

interface FlipClockProps {
  elapsedMs: number;
}

function splitMinutesSeconds(ms: number): { min: string; sec: string } {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return {
    min: String(min).padStart(2, '0'),
    sec: String(sec).padStart(2, '0'),
  };
}

export function FlipClock({ elapsedMs }: FlipClockProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const tickRef = useRef<TickInstance | null>(null);
  const lastKeyRef = useRef<string>('');

  const { min, sec } = splitMinutesSeconds(elapsedMs);
  const key = `${min}:${sec}`;

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    const instance = Tick.DOM.create(el, {
      value: { min: '00', sec: '00' },
    });
    tickRef.current = instance;
    lastKeyRef.current = '00:00';

    return () => {
      tickRef.current = null;
      Tick.DOM.destroy(el);
    };
  }, []);

  useEffect(() => {
    if (!tickRef.current || key === lastKeyRef.current) return;
    lastKeyRef.current = key;
    tickRef.current.value = { min, sec };
  }, [key, min, sec]);

  return (
    <div className="flip-clock-wrap" aria-label={`Elapsed time ${min}:${sec}`}>
      <div ref={rootRef} className="tick flip-clock">
        <div data-layout="horizontal fit" className="flip-clock-row">
          <span data-key="min" data-view="flip" />
          <span className="flip-clock-sep" aria-hidden="true">:</span>
          <span data-key="sec" data-view="flip" />
        </div>
      </div>
    </div>
  );
}
