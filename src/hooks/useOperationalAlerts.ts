'use client';

import { useEffect, useRef, useState } from 'react';

function playSoftChime(): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.32);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.34);
  } catch {
    // Ignore autoplay restriction before user gesture
  }
}

export function useOperationalAlerts(currentCount: number, label: string): {
  soundEnabled: boolean;
  toggleSound: () => void;
} {
  const [soundEnabled, setSoundEnabled] = useState(true);
  const prevCountRef = useRef<number | null>(null);

  useEffect(() => {
    if (prevCountRef.current === null) {
      prevCountRef.current = currentCount;
      return;
    }
    if (soundEnabled && currentCount > prevCountRef.current) {
      playSoftChime();
    }
    prevCountRef.current = currentCount;
  }, [currentCount, soundEnabled, label]);

  return {
    soundEnabled,
    toggleSound: () => setSoundEnabled((prev) => !prev),
  };
}
