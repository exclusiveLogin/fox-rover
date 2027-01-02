import { useEffect, useRef, useState } from 'react';
import { buttonPressed, padToDriveMapped, type PadDrive } from './padMap';
import { loadMap } from '../input/inputMap';

export type PadState = {
  connected: boolean;
  id: string;
  drive: PadDrive;
  stop: boolean;
  estop: boolean;
  axes: number[];
  buttons: boolean[];
};

const IDLE: PadState = {
  connected: false,
  id: '',
  drive: { x: 0, y: 0 },
  stop: false,
  estop: false,
  axes: [],
  buttons: [],
};

function firstPad(): Gamepad | null {
  const list = navigator.getGamepads?.() ?? [];
  for (const pad of list) {
    if (pad) return pad;
  }
  return null;
}

/** Опрос Gamepad API. Нет устройства — idle, пульт не ломаем. */
export function useGamepad(mode: 'dual' | 'single'): PadState {
  const [state, setState] = useState<PadState>(IDLE);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const pad = firstPad();
      if (!pad) {
        setState((prev) => (prev.connected ? IDLE : prev));
        return;
      }
      const map = loadMap();
      const stopIdx = map.stop.pad?.kind === 'button' ? map.stop.pad.index : 0;
      const estopIdx = map.estop.pad?.kind === 'button' ? map.estop.pad.index : 1;
      const next: PadState = {
        connected: true,
        id: pad.id,
        drive: padToDriveMapped(pad.axes, modeRef.current, map),
        stop: buttonPressed(pad.buttons, stopIdx),
        estop: buttonPressed(pad.buttons, estopIdx),
        axes: [...pad.axes],
        buttons: pad.buttons.map((b) => b.pressed),
      };
      setState((prev) =>
        prev.connected === next.connected &&
        prev.id === next.id &&
        prev.drive.x === next.drive.x &&
        prev.drive.y === next.drive.y &&
        prev.stop === next.stop &&
        prev.estop === next.estop &&
        prev.axes.length === next.axes.length &&
        prev.axes.every((v, i) => v === next.axes[i])
          ? prev
          : next,
      );
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return state;
}
