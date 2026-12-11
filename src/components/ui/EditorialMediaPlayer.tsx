'use client';

import { useEffect, useState } from 'react';
import { Pause, Play } from 'iconoir-react';
import type { ProductMedia } from '@/domain/entities/types';

interface EditorialMediaPlayerProps {
  media: ProductMedia;
  title: string;
}

/**
 * 4G-safe editorial media player.
 * Supports real <video preload="none"> streams/uploads and simulated reels (`reel://...`).
 */
export function EditorialMediaPlayer({ media, title }: EditorialMediaPlayerProps) {
  const isSimulatedReel = media.url.startsWith('reel://');
  const [playingReel, setPlayingReel] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!isSimulatedReel || !playingReel) return;
    const timer = window.setInterval(() => {
      setProgress((prev) => (prev >= 100 ? 0 : prev + 2));
    }, 160);
    return () => window.clearInterval(timer);
  }, [isSimulatedReel, playingReel]);

  if (media.tipo === 'FOTO') {
    return (
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-surface">
        <img
          src={media.url}
          alt={title}
          loading="lazy"
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  if (!isSimulatedReel) {
    return (
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-ink">
        <video
          src={media.url}
          poster={media.posterUrl}
          controls
          playsInline
          preload="none"
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div className="relative aspect-[3/4] w-full overflow-hidden bg-surface">
      <img
        src={media.posterUrl ?? '/media/vestido-linho-champagne.webp'}
        alt={`${title} — Vídeo`}
        className={`h-full w-full object-cover transition-transform duration-700 ${
          playingReel ? 'animate-slow-zoom' : ''
        }`}
      />

      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 p-4">
        <button
          type="button"
          onClick={() => setPlayingReel((prev) => !prev)}
          aria-label={playingReel ? 'Pausar vídeo' : 'Reproduzir vídeo'}
          className="flex h-12 w-12 items-center justify-center border border-line bg-ink/80 text-ivory transition-colors hover:border-ivory"
        >
          {playingReel ? (
            <Pause width={18} height={18} strokeWidth={1.3} />
          ) : (
            <Play width={18} height={18} strokeWidth={1.3} />
          )}
        </button>

        <span className="bg-ink/75 px-2.5 py-1 text-[11px] text-ivory tabular-nums">
          Vídeo · 0:08
        </span>
      </div>

      <div className="absolute inset-x-0 bottom-0 h-px bg-line">
        <div
          className="h-full bg-ivory transition-all duration-150"
          style={{ width: `${playingReel ? Math.max(progress, 6) : 0}%` }}
        />
      </div>
    </div>
  );
}
