import { useEffect, useRef } from 'react';

export type ListenKind = 'key' | 'pad-button' | 'pad-axis' | 'any-button';

type BindListenProps = {
  active: boolean;
  kind: ListenKind;
  onKey?: (code: string) => void;
  onPadButton?: (index: number) => void;
  onPadAxis?: (index: number, invert: boolean) => void;
  onCancel: () => void;
};

function firstPad(): Gamepad | null {
  const list = navigator.getGamepads?.() ?? [];
  for (const pad of list) {
    if (pad) return pad;
  }
  return null;
}

/** Ждёт клавишу или жест пада, как назначение в играх. Escape — отмена. */
export function BindListen({ active, kind, onKey, onPadButton, onPadAxis, onCancel }: BindListenProps) {
  const armed = useRef(false);
  const axis0 = useRef<number[]>([]);
  const btn0 = useRef<boolean[]>([]);
  const keyRef = useRef(onKey);
  const btnRef = useRef(onPadButton);
  const axisRef = useRef(onPadAxis);
  const cancelRef = useRef(onCancel);
  keyRef.current = onKey;
  btnRef.current = onPadButton;
  axisRef.current = onPadAxis;
  cancelRef.current = onCancel;

  useEffect(() => {
    if (!active) return;
    armed.current = false;
    const pad = firstPad();
    axis0.current = pad ? [...pad.axes] : [];
    btn0.current = pad ? pad.buttons.map((b) => b.pressed) : [];
    const arm = window.setTimeout(() => {
      armed.current = true;
    }, 180);

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.code === 'Escape') {
        ev.preventDefault();
        cancelRef.current();
        return;
      }
      if (!armed.current) return;
      if (kind === 'pad-axis' || kind === 'pad-button') return;
      ev.preventDefault();
      keyRef.current?.(ev.code);
    };

    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (!armed.current) return;
      const now = firstPad();
      if (!now) return;
      if (kind === 'key') return;
      if (kind === 'pad-button' || kind === 'any-button') {
        now.buttons.forEach((b, i) => {
          if (b.pressed && !btn0.current[i]) btnRef.current?.(i);
        });
      }
      if (kind === 'pad-axis') {
        now.axes.forEach((v, i) => {
          const base = axis0.current[i] ?? 0;
          if (Math.abs(v - base) >= 0.65) axisRef.current?.(i, v < base);
        });
      }
    };
    raf = requestAnimationFrame(tick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(arm);
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [active, kind]);

  return null;
}
