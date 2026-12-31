'use client';

import { useEffect, useRef } from 'react';

type MusicElements = {
  button: HTMLButtonElement;
  audio: HTMLAudioElement;
  status: HTMLElement | null;
};

let musicScript: Promise<void> | null = null;

// Load /music.js on demand after hydration — never via a layout <script>
// that would mutate React-owned DOM before hydration. The shared script
// only defines window.mountBackgroundMusic; mounting stays explicit here.
function loadMusicScript(): Promise<void> {
  if (window.mountBackgroundMusic) return Promise.resolve();
  musicScript ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = '/music.js';
    script.onload = () => resolve();
    script.onerror = () => {
      musicScript = null;
      reject(new Error('music.js failed to load'));
    };
    document.body.appendChild(script);
  });
  return musicScript;
}

declare global {
  interface Window {
    mountBackgroundMusic?: (elements: MusicElements) => () => void;
  }
}

export default function BackgroundMusic() {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const statusRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const button = buttonRef.current;
    const audio = audioRef.current;
    if (!button || !audio) return;
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    loadMusicScript()
      .then(() => {
        if (!cancelled && window.mountBackgroundMusic) {
          cleanup = window.mountBackgroundMusic({ button, audio, status: statusRef.current });
        }
      })
      .catch(() => {
        if (!cancelled && statusRef.current) statusRef.current.textContent = 'Không phát được nhạc.';
      });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, []);

  return <>
    <button ref={buttonRef} type="button" className="music-toggle" data-music-toggle aria-pressed={true}>
      <span className="vinyl" data-vinyl aria-hidden="true" /><span data-music-label>Tắt nhạc</span>
    </button>
    <audio
      ref={audioRef}
      data-music-audio
      src="/nhac_nen_LE_TOT_NGHIEP.m4a"
      preload="none"
      loop
    />
    <span ref={statusRef} className="music-error" data-music-error role="status" />
  </>;
}
