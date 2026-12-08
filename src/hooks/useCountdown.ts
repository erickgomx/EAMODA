'use client';

import { useEffect, useState } from 'react';

export function useCountdown(expiresAtIso: string): {
  remainingMs: number;
  formatted: string;
  isExpired: boolean;
} {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const targetMs = new Date(expiresAtIso).getTime();
  const remainingMs = Math.max(0, targetMs - nowMs);
  const totalSeconds = Math.floor(remainingMs / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  return {
    remainingMs,
    formatted,
    isExpired: remainingMs <= 0,
  };
}
