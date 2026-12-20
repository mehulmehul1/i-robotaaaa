import React, { useState } from 'react';
import {
  Aperture,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Eye,
  Layers,
  RotateCw,
  Sliders,
  Sparkles,
  SunMoon,
} from 'lucide-react';
import type { IRobotEngine, StudioState } from '../game/engine';
import { STUDIO_ART_MODES, STUDIO_CAM_PRESETS, STUDIO_FROST_MODES, type StudioCamPreset } from '../game/studioCabinet';

interface StudioRailProps {
  engineRef: React.RefObject<IRobotEngine | null>;
}

const CAM_ITEMS: { key: StudioCamPreset; icon: React.ReactNode }[] = [
  { key: 'hero', icon: <Aperture className="w-3.5 h-3.5" aria-hidden="true" /> },
  { key: 'front', icon: <Eye className="w-3.5 h-3.5" aria-hidden="true" /> },
  { key: 'deck', icon: <Sliders className="w-3.5 h-3.5" aria-hidden="true" /> },
  { key: 'side', icon: <Layers className="w-3.5 h-3.5" aria-hidden="true" /> },
  { key: 'coin', icon: <CircleDot className="w-3.5 h-3.5" aria-hidden="true" /> },
  { key: 'rear', icon: <Sparkles className="w-3.5 h-3.5" aria-hidden="true" /> },
];

const DEFAULT_STATE: StudioState = {
  artIndex: 1,
  artLabel: STUDIO_ART_MODES[1].label,
  frostIndex: 0,
  frostLabel: STUDIO_FROST_MODES[0].label,
  exploded: false,
  dark: false,
  orbit: false,
  camPreset: null,
};

export const StudioRail: React.FC<StudioRailProps> = ({ engineRef }) => {
  const [state, setState] = useState<StudioState>(() => engineRef.current?.getStudioState() ?? DEFAULT_STATE);
  const [collapsed, setCollapsed] = useState(false);

  const engine = () => engineRef.current;

  const pickCam = (preset: StudioCamPreset) => {
    engine()?.setStudioCam(preset);
    setState((prev) => ({ ...prev, camPreset: preset, orbit: false }));
  };

  const cycleArt = () => {
    const next = engine()?.cycleStudioArt();
    if (next) setState((prev) => ({ ...prev, ...next }));
  };

  const cycleFrost = () => {
    const next = engine()?.cycleStudioFrost();
    if (next) setState((prev) => ({ ...prev, ...next }));
  };

  const toggleExplode = () => {
    const exploded = engine()?.toggleStudioExplode();
    if (exploded !== undefined) setState((prev) => ({ ...prev, exploded }));
  };

  const toggleDark = () => {
    const dark = engine()?.toggleStudioDark();
    if (dark !== undefined) setState((prev) => ({ ...prev, dark }));
  };

  const toggleOrbit = () => {
    const next = !state.orbit;
    engine()?.setStudioOrbit(next);
    setState((prev) => ({ ...prev, orbit: next, camPreset: next ? null : prev.camPreset }));
  };

  const chipBase =
    'w-full inline-flex items-center gap-2 rounded-full px-2.5 py-1.5 text-[10.5px] font-semibold tracking-tight transition-colors cursor-pointer';

  return (
    <aside
      aria-label="Translucent studio cabinet controls"
      className="fixed left-3 sm:left-4 top-1/2 -translate-y-1/2 z-40 pointer-events-auto select-none"
    >
      <div
        className="flex flex-col gap-1 rounded-[20px] p-1.5 backdrop-blur-xl"
        style={{
          width: collapsed ? 40 : 146,
          background: 'rgba(15, 18, 25, 0.86)',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          boxShadow: '0 12px 36px rgba(0, 0, 0, 0.28)',
        }}
      >
        <div className="flex items-center justify-between px-1.5 pt-0.5 pb-1">
          {!collapsed && (
            <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-white/45">Studio</span>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand studio rail' : 'Collapse studio rail'}
            title={collapsed ? 'Expand studio rail' : 'Collapse studio rail'}
            className="cursor-pointer ml-auto w-6 h-6 rounded-full inline-flex items-center justify-center text-white/55 hover:text-white hover:bg-white/10 transition-colors"
          >
            {collapsed ? (
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        {CAM_ITEMS.map(({ key, icon }) => {
          const active = state.camPreset === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => pickCam(key)}
              aria-pressed={active}
              title={`Camera: ${STUDIO_CAM_PRESETS[key].label}`}
              className={`${chipBase} justify-start ${
                active
                  ? 'bg-[#f4f5f8] text-[#111318]'
                  : 'text-white/70 hover:text-white hover:bg-white/[0.08]'
              } ${collapsed ? 'justify-center px-0' : ''}`}
            >
              {icon}
              {!collapsed && <span className="truncate">{STUDIO_CAM_PRESETS[key].label}</span>}
            </button>
          );
        })}

        <span className="h-px bg-white/10 mx-1.5 my-0.5" aria-hidden="true" />

        <button
          type="button"
          onClick={cycleArt}
          title={`Artwork: ${state.artLabel} (click to cycle)`}
          className={`${chipBase} justify-start ${
            state.artIndex > 0 ? 'text-white/90 bg-white/[0.08]' : 'text-white/55 hover:text-white hover:bg-white/[0.06]'
          } ${collapsed ? 'justify-center px-0' : ''}`}
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {!collapsed && <span className="truncate">{state.artLabel}</span>}
        </button>

        <button
          type="button"
          onClick={cycleFrost}
          title={`Glass frost: ${state.frostLabel} (click to cycle)`}
          className={`${chipBase} justify-start ${
            state.frostIndex < 2 ? 'text-white/90 bg-white/[0.08]' : 'text-white/55 hover:text-white hover:bg-white/[0.06]'
          } ${collapsed ? 'justify-center px-0' : ''}`}
        >
          <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {!collapsed && <span className="truncate">{state.frostLabel}</span>}
        </button>

        <button
          type="button"
          onClick={toggleExplode}
          aria-pressed={state.exploded}
          title="Exploded shell view"
          className={`${chipBase} justify-start ${
            state.exploded ? 'bg-[#f4f5f8] text-[#111318]' : 'text-white/70 hover:text-white hover:bg-white/[0.08]'
          } ${collapsed ? 'justify-center px-0' : ''}`}
        >
          <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {!collapsed && <span className="truncate">Explode</span>}
        </button>

        <button
          type="button"
          onClick={toggleDark}
          aria-pressed={state.dark}
          title="Toggle dark obsidian studio"
          className={`${chipBase} justify-start ${
            state.dark ? 'bg-[#f4f5f8] text-[#111318]' : 'text-white/70 hover:text-white hover:bg-white/[0.08]'
          } ${collapsed ? 'justify-center px-0' : ''}`}
        >
          <SunMoon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {!collapsed && <span className="truncate">Dark Studio</span>}
        </button>

        <button
          type="button"
          onClick={toggleOrbit}
          aria-pressed={state.orbit}
          title="Auto-orbit camera"
          className={`${chipBase} justify-start ${
            state.orbit ? 'bg-[#f4f5f8] text-[#111318]' : 'text-white/70 hover:text-white hover:bg-white/[0.08]'
          } ${collapsed ? 'justify-center px-0' : ''}`}
        >
          <RotateCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {!collapsed && <span className="truncate">Orbit</span>}
        </button>
      </div>
    </aside>
  );
};
