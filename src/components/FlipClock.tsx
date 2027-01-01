import { useEffect, useRef } from 'react';
import Tick, { type TickInstance } from '@pqina/flip';
import '@pqina/flip/dist/flip.min.css';

interface FlipClockProps {
  elapsedMs: number;
}

interface ClockDigits {
  m1: string;
  m2: string;
  s1: string;
  s2: string;
}

function toDigits(ms: number): ClockDigits {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.min(99, Math.floor(totalSec / 60));
  const sec = totalSec % 60;
  const mm = String(min).padStart(2, '0');
  const ss = String(sec).padStart(2, '0');
  return {
    m1: mm[0],
    m2: mm[1],
    s1: ss[0],
    s2: ss[1],
  };
}

export function FlipClock({ elapsedMs }: FlipClockProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const tickRef = useRef<TickInstance | null>(null);
  const lastKeyRef = useRef<string>('');
  const latestDigitsRef = useRef<ClockDigits>(toDigits(elapsedMs));

  const digits = toDigits(elapsedMs);
  latestDigitsRef.current = digits;
  const key = `${digits.m1}${digits.m2}:${digits.s1}${digits.s2}`;

  // Build @pqina/flip DOM imperatively so React 19 StrictMode remounts cleanly
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const tickEl = document.createElement('div');
    tickEl.className = 'tick flip-clock';
    tickEl.setAttribute('aria-hidden', 'true');
    tickEl.innerHTML =
      '<div data-layout="horizontal center" class="flip-clock-row">' +
      '<span data-key="m1" data-view="flip"></span>' +
      '<span data-key="m2" data-view="flip"></span>' +
      '<span class="flip-clock-sep" aria-hidden="true">:</span>' +
      '<span data-key="s1" data-view="flip"></span>' +
      '<span data-key="s2" data-view="flip"></span>' +
      '</div>';

    host.appendChild(tickEl);
    const initial = latestDigitsRef.current;
    const instance = Tick.DOM.create(tickEl, {
      value: { m1: initial.m1, m2: initial.m2, s1: initial.s1, s2: initial.s2 },
    });
    tickRef.current = instance;
    lastKeyRef.current = `${initial.m1}${initial.m2}:${initial.s1}${initial.s2}`;

    return () => {
      tickRef.current = null;
      lastKeyRef.current = '';
      Tick.DOM.destroy(tickEl);
      tickEl.remove();
    };
  }, []);

  useEffect(() => {
    if (!tickRef.current || key === lastKeyRef.current) return;
    lastKeyRef.current = key;
    tickRef.current.value = {
      m1: digits.m1,
      m2: digits.m2,
      s1: digits.s1,
      s2: digits.s2,
    };
  }, [key, digits.m1, digits.m2, digits.s1, digits.s2]);

  return (
    <div
      ref={hostRef}
      className="flip-clock-wrap"
      role="timer"
      aria-label={`Elapsed time ${key}`}
    />
  );
}
