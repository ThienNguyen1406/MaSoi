'use client';
import { useEffect, useState } from 'react';
import { gameSfx } from '@/lib/game-sfx';

export function SoundToggle({ className }: { className?: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    setOn(gameSfx.enabled());
    const unlock = () => gameSfx.unlock();
    document.addEventListener('pointerdown', unlock, { once: true, passive: true });
    return () => document.removeEventListener('pointerdown', unlock);
  }, []);
  return (
    <button
      type="button"
      className={className ?? 'btn btn-small btn-ghost room-sound-btn'}
      aria-pressed={on}
      aria-label={on ? 'Tắt âm thanh game' : 'Bật âm thanh game'}
      title={on ? 'Tắt âm thanh' : 'Bật âm thanh'}
      onClick={() => {
        const next = !on;
        gameSfx.setEnabled(next);
        if (next) gameSfx.play('tap');
        setOn(next);
      }}
    >
      {on ? '🔊' : '🔇'}
    </button>
  );
}