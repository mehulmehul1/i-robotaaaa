import React, { useRef, useState } from 'react';

interface TouchControlsProps {
  visible: boolean;
  onMove: (x: number, y: number) => void;
  onJump: () => void;
  onFireChange: (active: boolean) => void;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  visible,
  onMove,
  onJump,
  onFireChange,
}) => {
  const zoneRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });

  if (!visible) return null;

  const updateStick = (clientX: number, clientY: number) => {
    const el = zoneRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dx = clientX - (rect.left + rect.width / 2);
    const dy = clientY - (rect.top + rect.height / 2);
    const dist = Math.min(44, Math.hypot(dx, dy));
    const angle = Math.atan2(dy, dx);
    const ox = Math.cos(angle) * dist;
    const oy = Math.sin(angle) * dist;
    setKnobOffset({ x: ox, y: oy });
    onMove(ox / 44, oy / 44);
  };

  return (
    <div className="fixed inset-0 z-30 pointer-events-none">
      <div
        ref={zoneRef}
        className="pointer-events-auto absolute bottom-6 left-5 w-[124px] h-[124px] rounded-full bg-cyan-400/15 border-2 border-cyan-400/45 touch-none"
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateStick(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current) updateStick(e.clientX, e.clientY);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
          setKnobOffset({ x: 0, y: 0 });
          onMove(0, 0);
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
          setKnobOffset({ x: 0, y: 0 });
          onMove(0, 0);
        }}
      >
        <div
          className="absolute top-1/2 left-1/2 w-[50px] h-[50px] -mt-[25px] -ml-[25px] rounded-full"
          style={{
            background: 'radial-gradient(circle, #06d8f5, #005599)',
            transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
          }}
        />
      </div>

      <div className="pointer-events-auto absolute bottom-7 right-5 flex gap-3">
        <button
          type="button"
          aria-label="Fire laser"
          className="w-16 h-16 rounded-full text-xs font-extrabold uppercase tracking-wider text-white bg-pink-500/35 border-2 border-pink-400 active:scale-95"
          onPointerDown={() => onFireChange(true)}
          onPointerUp={() => onFireChange(false)}
          onPointerCancel={() => onFireChange(false)}
          onPointerLeave={() => onFireChange(false)}
        >
          Fire
        </button>
        <button
          type="button"
          aria-label="Jump"
          className="w-16 h-16 rounded-full text-xs font-extrabold uppercase tracking-wider text-slate-950 bg-amber-300/90 border-2 border-amber-200 active:scale-95"
          onPointerDown={onJump}
        >
          Jump
        </button>
      </div>
    </div>
  );
};
