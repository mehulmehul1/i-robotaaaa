import React from 'react';
import {
  Box,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { CabinetFraming, CameraViewMode, GameEra } from '../game/types';

interface TitleScreenProps {
  era: GameEra;
  cameraView: CameraViewMode;
  cabinetFraming: CabinetFraming;
  muted: boolean;
  bestScore: number;
  onStartAaa: () => void;
  onStartClassic: () => void;
  onStartDoodle: () => void;
  onSetEra: (era: GameEra) => void;
  onToggleCameraView: () => void;
  onToggleCabinetFraming: () => void;
  onToggleMute: () => void;
  onToggleDiagnostics: () => void;
}

const BrandMark: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true" className="shrink-0">
    <polygon points="9,1.5 16,5.5 9,9.5 2,5.5" fill="#e11d48" />
    <polygon points="2,5.5 9,9.5 9,16.5 2,12.5" fill="#9f1239" />
    <polygon points="16,5.5 9,9.5 9,16.5 16,12.5" fill="#f59e0b" />
  </svg>
);

export const TitleScreen: React.FC<TitleScreenProps> = ({
  era,
  cameraView,
  cabinetFraming,
  muted,
  bestScore,
  onStartAaa,
  onStartClassic,
  onStartDoodle,
  onSetEra,
  onToggleCameraView,
  onToggleCabinetFraming,
  onToggleMute,
  onToggleDiagnostics,
}) => {
  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-between px-4 sm:px-6 py-4 sm:py-5 pointer-events-none">
      {/* Top Bar: Borderless Wordmark Left + Minimal Circular Utility Icons Right */}
      <div className="w-full flex items-center justify-between">
        <div
          className="flex items-center gap-2.5 pointer-events-auto rounded-full px-3 py-1.5"
          style={{
            background: 'rgba(18, 21, 28, 0.72)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            backdropFilter: 'blur(8px)',
          }}
        >
          <BrandMark />
          <span className="text-[13px] font-semibold tracking-tight text-white/95 leading-none">
            i, robot
          </span>
          <span
            className="hidden sm:inline text-[11px] font-mono-num text-white/55 pl-1"
            aria-label={`Best score ${bestScore}`}
          >
            {String(bestScore).padStart(6, '0')}
          </span>
        </div>

        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={onToggleCabinetFraming}
            aria-label={cabinetFraming === 'focus' ? 'Show full cabinet' : 'Focus on screen and controls'}
            title={cabinetFraming === 'focus' ? 'Full cabinet view' : 'Focused hero view'}
            className="cursor-pointer h-8 px-3 rounded-full inline-flex items-center gap-1.5 text-[11px] font-medium text-white/80 hover:text-white transition-colors"
            style={{
              background: 'rgba(18, 21, 28, 0.72)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
            }}
          >
            <Box className="w-3.5 h-3.5 text-white/65" aria-hidden="true" />
            <span>{cabinetFraming === 'focus' ? 'Full cab' : 'Focus'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleDiagnostics}
            aria-label="Open atlas and diagnostics"
            title="Atlas & Diagnostics [T]"
            className="cursor-pointer w-8 h-8 rounded-full inline-flex items-center justify-center text-white/75 hover:text-white transition-colors"
            style={{
              background: 'rgba(18, 21, 28, 0.72)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
            }}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Bottom Centered Minimal Hardware Dock */}
      <div className="w-full flex justify-center pointer-events-none">
        <nav
          aria-label="Game modes and display controls"
          className="pointer-events-auto inline-flex items-center gap-1 rounded-full px-2 py-1.5"
          style={{
            background: 'rgba(17, 20, 27, 0.92)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            boxShadow: '0 14px 40px rgba(0, 0, 0, 0.42)',
          }}
        >
          <button
            type="button"
            data-start="true"
            onClick={onStartAaa}
            className="cursor-pointer whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold tracking-tight text-[#111318] bg-[#f4f5f8] hover:bg-white transition-colors"
          >
            Play
          </button>

          <button
            type="button"
            onClick={onStartClassic}
            className="cursor-pointer whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium text-white/72 hover:text-white hover:bg-white/[0.08] transition-colors"
          >
            1984
          </button>

          <button
            type="button"
            onClick={onStartDoodle}
            className="cursor-pointer whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium text-white/72 hover:text-white hover:bg-white/[0.08] transition-colors"
          >
            Doodle
          </button>

          <span className="h-4 w-px bg-white/[0.12] mx-1" aria-hidden="true" />

          {/* Tactile Era Swatch Dots */}
          <div className="flex items-center gap-2 px-1.5" role="group" aria-label="Visual era">
            <button
              type="button"
              onClick={() => onSetEra('aaa')}
              aria-label="Modern PBR era"
              aria-pressed={era === 'aaa'}
              title="Modern PBR [M]"
              className={`cursor-pointer w-3.5 h-3.5 rounded-full transition-transform hover:scale-110 ${
                era === 'aaa' ? 'ring-1 ring-white/85 ring-offset-2 ring-offset-[#11141b]' : 'opacity-65 hover:opacity-100'
              }`}
              style={{ background: '#7dd3fc' }}
            />
            <button
              type="button"
              onClick={() => onSetEra('classic')}
              aria-label="1984 classic era"
              aria-pressed={era === 'classic'}
              title="1984 Classic [M]"
              className={`cursor-pointer w-3.5 h-3.5 rounded-full transition-transform hover:scale-110 ${
                era === 'classic' ? 'ring-1 ring-white/85 ring-offset-2 ring-offset-[#11141b]' : 'opacity-65 hover:opacity-100'
              }`}
              style={{ background: '#fbbf24' }}
            />
          </div>

          <span className="h-4 w-px bg-white/[0.12] mx-1" aria-hidden="true" />

          <button
            type="button"
            onClick={onToggleCameraView}
            aria-label={
              cameraView === 'cabinet'
                ? 'Dive into fullscreen screen view'
                : 'Return to arcade cabinet view'
            }
            title={cameraView === 'cabinet' ? 'Dive in [V]' : 'Cabinet [V]'}
            className="cursor-pointer w-7 h-7 rounded-full inline-flex items-center justify-center text-white/70 hover:text-white hover:bg-white/[0.08] transition-colors"
          >
            {cameraView === 'cabinet' ? (
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            title="Audio [X]"
            className="cursor-pointer w-7 h-7 rounded-full inline-flex items-center justify-center text-white/70 hover:text-white hover:bg-white/[0.08] transition-colors"
          >
            {muted ? (
              <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </nav>
      </div>
    </div>
  );
};
