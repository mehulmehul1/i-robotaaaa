import React from 'react';
import {
  Box,
  Camera,
  Home,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatClock, formatScore } from '../game/rules';
import type { GameEra, HudSnapshot } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  onSetEra: (era: GameEra) => void;
  onToggleCameraView: () => void;
  onToggleCabinetFraming: () => void;
  onCycleCam: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onToggleDiagnostics: () => void;
  onReturnTitle: () => void;
  onDoodleNext: () => void;
  onDoodleTogglePaint: () => void;
  onDoodleToggleSpin: () => void;
  onDoodleClear: () => void;
  onDoodleResetView: () => void;
}

const BrandMark: React.FC = () => (
  <svg width="15" height="15" viewBox="0 0 18 18" aria-hidden="true" className="shrink-0">
    <polygon points="9,1.5 16,5.5 9,9.5 2,5.5" fill="#e11d48" />
    <polygon points="2,5.5 9,9.5 9,16.5 2,12.5" fill="#9f1239" />
    <polygon points="16,5.5 9,9.5 9,16.5 16,12.5" fill="#f59e0b" />
  </svg>
);

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  onSetEra,
  onToggleCameraView,
  onToggleCabinetFraming,
  onCycleCam,
  onToggleMute,
  onTogglePause,
  onToggleDiagnostics,
  onReturnTitle,
  onDoodleNext,
  onDoodleTogglePaint,
  onDoodleToggleSpin,
  onDoodleClear,
  onDoodleResetView,
}) => {
  const blurAfterClick = (e: React.MouseEvent<HTMLButtonElement>, fn: () => void) => {
    e.currentTarget.blur();
    fn();
  };

  const eyeLabel =
    hud.eyeState === 'red'
      ? 'Eye Red'
      : hud.eyeState === 'opening'
        ? 'Alert'
        : 'Safe';

  const eyeColor =
    hud.eyeState === 'red'
      ? '#f43f5e'
      : hud.eyeState === 'opening'
        ? '#f59e0b'
        : '#34d399';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between px-4 sm:px-6 py-4 sm:py-5">
      {/* Top Row: Minimal Borderless Telemetry Left, Hairline Status Center, Circular Controls Right */}
      <div className="flex items-center justify-between gap-3">
        {/* Top-Left: Wordmark + Quiet Inline Tabular Telemetry */}
        <div className="hud-panel pointer-events-auto flex items-center gap-3">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => blurAfterClick(e, onReturnTitle)}
            aria-label="Return to title screen"
            className="cursor-pointer inline-flex items-center gap-2 text-white/95 hover:text-white transition-colors"
          >
            <BrandMark />
            <span className="hidden sm:inline text-[13px] font-semibold tracking-tight leading-none">
              i, robot
            </span>
          </button>

          <span className="h-3.5 w-px bg-white/15" aria-hidden="true" />

          <div className="flex items-center gap-2.5 text-xs font-mono-num">
            <span
              className="font-semibold text-white tracking-tight"
              data-testid="hud-score"
              title="Score"
            >
              {formatScore(hud.score)}
            </span>

            <span className="text-white/30" aria-hidden="true">·</span>

            {hud.mode === 'arena' ? (
              <span className="text-white/70 whitespace-nowrap">
                S{hud.sector}
                <span className="ml-1.5 text-rose-400 font-semibold" data-testid="hud-reds">
                  {hud.redsLeft}
                </span>
              </span>
            ) : hud.mode === 'space' ? (
              <span className="text-white/70 whitespace-nowrap">
                {hud.spaceBossMode ? 'Boss' : formatClock(hud.spaceTimer)}
              </span>
            ) : (
              <span className="text-white/70 whitespace-nowrap">
                {formatClock(hud.doodle.timerSec)}
              </span>
            )}

            {hud.mode !== 'doodle' && (
              <>
                <span className="text-white/30" aria-hidden="true">·</span>
                <div
                  className="flex items-center gap-1"
                  aria-label={`${hud.lives} lives remaining`}
                  data-testid="hud-lives"
                >
                  {Array.from({ length: Math.max(3, hud.maxLives) }).map((_, i) => (
                    <span
                      key={i}
                      className="w-1.5 h-1.5 rounded-full transition-colors"
                      style={{
                        backgroundColor:
                          i < hud.lives ? '#f4f5f8' : 'rgba(255, 255, 255, 0.18)',
                      }}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Top-Center: Whisper-Quiet Hairline Eye / Boss Status */}
        <div className="hidden md:flex flex-col items-center pointer-events-none">
          {hud.mode === 'arena' && (
            <div
              className="flex items-center gap-2.5 px-3 py-1 rounded-full"
              style={{
                background: 'rgba(17, 20, 27, 0.72)',
                border: '1px solid rgba(255, 255, 255, 0.10)',
              }}
              data-testid="eye-status"
            >
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: eyeColor }}
              />
              <span
                className="text-[10px] font-semibold uppercase tracking-[0.12em] whitespace-nowrap"
                style={{ color: eyeColor }}
              >
                {eyeLabel}
              </span>
              <div className="w-16 h-0.5 rounded-full bg-white/12 overflow-hidden">
                <div
                  className="h-full origin-left transition-transform duration-100"
                  style={{
                    backgroundColor: eyeColor,
                    transform: `scaleX(${Math.max(0, Math.min(1, hud.eyeProgress))})`,
                  }}
                />
              </div>
              {hud.combo >= 2 && (
                <span className="font-mono-num text-[10px] font-semibold text-amber-300">
                  {hud.combo}x
                </span>
              )}
            </div>
          )}

          {hud.mode === 'space' && hud.spaceBossMode && (
            <div
              className="flex items-center gap-2.5 px-3 py-1 rounded-full"
              style={{
                background: 'rgba(17, 20, 27, 0.72)',
                border: '1px solid rgba(255, 255, 255, 0.10)',
              }}
              data-testid="boss-hp-bar"
            >
              <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-rose-400">
                Boss
              </span>
              <div className="w-24 h-1 rounded-full bg-white/12 overflow-hidden">
                <div
                  className="h-full bg-rose-500 origin-left transition-transform duration-150"
                  style={{ transform: `scaleX(${Math.max(0, hud.bossHp / hud.bossMaxHp)})` }}
                />
              </div>
              <span className="font-mono-num text-[10px] text-white/70">
                {hud.bossHp}/{hud.bossMaxHp}
              </span>
            </div>
          )}
        </div>

        {/* Top-Right: Minimal Circular Utility Icon Buttons */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => blurAfterClick(e, onToggleMute)}
            aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
            title="Audio [X]"
            className="hud-action cursor-pointer w-8 h-8 rounded-full inline-flex items-center justify-center text-white/72 hover:text-white transition-colors"
            style={{
              background: 'rgba(17, 20, 27, 0.72)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
            }}
          >
            {hud.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => blurAfterClick(e, onTogglePause)}
            aria-label={hud.shellState === 'paused' ? 'Resume game' : 'Pause game'}
            title="Pause [P / Esc]"
            className="hud-action cursor-pointer w-8 h-8 rounded-full inline-flex items-center justify-center text-white/72 hover:text-white transition-colors"
            style={{
              background: 'rgba(17, 20, 27, 0.72)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
            }}
          >
            {hud.shellState === 'paused' ? (
              <Play className="w-3.5 h-3.5" />
            ) : (
              <Pause className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => blurAfterClick(e, onToggleDiagnostics)}
            aria-label="Open sector warp and diagnostics"
            title="Diagnostics & Atlas [T]"
            className="hud-action cursor-pointer w-8 h-8 rounded-full inline-flex items-center justify-center text-white/72 hover:text-white transition-colors"
            style={{
              background: 'rgba(17, 20, 27, 0.72)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
            }}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => blurAfterClick(e, onReturnTitle)}
            aria-label="Return to title screen"
            title="Title"
            className="hud-action cursor-pointer w-8 h-8 rounded-full hidden sm:inline-flex items-center justify-center text-white/72 hover:text-white transition-colors"
            style={{
              background: 'rgba(17, 20, 27, 0.72)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
            }}
          >
            <Home className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Compact Mobile Eye Status Row */}
      {hud.mode === 'arena' && (
        <div
          className="md:hidden self-center mt-1 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold uppercase tracking-[0.12em]"
          style={{
            background: 'rgba(17, 20, 27, 0.82)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            color: eyeColor,
          }}
        >
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: eyeColor }}
          />
          {eyeLabel}
        </div>
      )}

      {/* Center Unobstructed */}
      <div className="flex-1" />

      {/* Restrained Callout Toast */}
      {hud.callout.visible && (
        <div className="self-center text-center pointer-events-none max-w-sm mb-2.5">
          <div
            className="inline-block px-4 py-1.5 rounded-xl"
            style={{
              background: 'rgba(17, 20, 27, 0.90)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
            }}
          >
            <div className="text-xs font-semibold tracking-tight text-white">
              {hud.callout.main}
            </div>
            {hud.callout.sub && (
              <div className="text-[11px] text-white/60 mt-0.5">{hud.callout.sub}</div>
            )}
          </div>
        </div>
      )}

      {/* Unified Bottom Centered Dock */}
      <div className="w-full flex justify-center pointer-events-none">
        {hud.mode === 'doodle' ? (
          <div
            className="pointer-events-auto inline-flex flex-wrap items-center justify-center gap-1 rounded-full px-2 py-1.5 max-w-[96vw]"
            style={{
              background: 'rgba(17, 20, 27, 0.92)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              boxShadow: '0 14px 40px rgba(0, 0, 0, 0.42)',
            }}
          >
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => blurAfterClick(e, onDoodleNext)}
              className="cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold text-[#111318] bg-[#f4f5f8] hover:bg-white transition-colors"
            >
              Next Shape
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => blurAfterClick(e, onDoodleTogglePaint)}
              className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                hud.doodle.paint
                  ? 'bg-white/16 text-white'
                  : 'text-white/60 hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              Trail {hud.doodle.paint ? 'On' : 'Off'}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => blurAfterClick(e, onDoodleToggleSpin)}
              className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                hud.doodle.spin
                  ? 'bg-white/16 text-white'
                  : 'text-white/60 hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              Spin
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => blurAfterClick(e, onDoodleResetView)}
              aria-label="Reset 3D camera view"
              title="Reset view [C]"
              className="cursor-pointer w-7 h-7 rounded-full inline-flex items-center justify-center text-white/70 hover:text-white hover:bg-white/[0.08] transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => blurAfterClick(e, onDoodleClear)}
              className="cursor-pointer rounded-full px-2.5 py-1.5 text-xs font-medium text-white/65 hover:text-white hover:bg-white/[0.08] transition-colors"
            >
              Clear
            </button>
            <span className="h-4 w-px bg-white/[0.12] mx-0.5 hidden sm:block" aria-hidden="true" />
            <span className="hidden sm:inline text-[11px] font-mono-num text-white/55 px-1.5">
              {hud.doodle.artifactName} · {hud.doodle.trailCount}
            </span>
            <span className="h-4 w-px bg-white/[0.12] mx-0.5" aria-hidden="true" />
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => blurAfterClick(e, onToggleCameraView)}
              aria-label={hud.cameraView === 'cabinet' ? 'Dive into fullscreen' : 'Return to cabinet'}
              title="Cabinet / Fullscreen [V]"
              className="cursor-pointer w-7 h-7 rounded-full inline-flex items-center justify-center text-white/70 hover:text-white hover:bg-white/[0.08] transition-colors"
            >
              {hud.cameraView === 'cabinet' ? (
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        ) : (
          <div
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5"
            style={{
              background: 'rgba(17, 20, 27, 0.90)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              boxShadow: '0 14px 40px rgba(0, 0, 0, 0.42)',
            }}
          >
            {/* Era Swatches */}
            <div className="flex items-center gap-2 px-1" role="group" aria-label="Visual era">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => blurAfterClick(e, () => onSetEra('aaa'))}
                aria-label="Modern PBR era"
                aria-pressed={hud.era === 'aaa'}
                title="Modern PBR [M]"
                className={`cursor-pointer w-3.5 h-3.5 rounded-full transition-transform hover:scale-110 ${
                  hud.era === 'aaa'
                    ? 'ring-1 ring-white/85 ring-offset-2 ring-offset-[#11141b]'
                    : 'opacity-65 hover:opacity-100'
                }`}
                style={{ background: '#7dd3fc' }}
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => blurAfterClick(e, () => onSetEra('classic'))}
                aria-label="1984 classic era"
                aria-pressed={hud.era === 'classic'}
                title="1984 Classic [M]"
                className={`cursor-pointer w-3.5 h-3.5 rounded-full transition-transform hover:scale-110 ${
                  hud.era === 'classic'
                    ? 'ring-1 ring-white/85 ring-offset-2 ring-offset-[#11141b]'
                    : 'opacity-65 hover:opacity-100'
                }`}
                style={{ background: '#fbbf24' }}
              />
            </div>

            <span className="h-4 w-px bg-white/[0.12]" aria-hidden="true" />

            {hud.mode === 'arena' && (
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => blurAfterClick(e, onCycleCam)}
                aria-label={`Cycle camera zoom, currently ${hud.camLabel}`}
                title="Zoom [C]"
                className="cursor-pointer h-7 px-2 rounded-full inline-flex items-center gap-1 text-[11px] font-mono-num text-white/72 hover:text-white hover:bg-white/[0.08] transition-colors"
              >
                <Camera className="w-3 h-3" aria-hidden="true" />
                <span>{hud.camLabel}</span>
              </button>
            )}

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => blurAfterClick(e, onToggleCabinetFraming)}
              aria-label={hud.cabinetFraming === 'full' ? 'Zoom back to CRT' : 'Show full cabinet'}
              title={hud.cabinetFraming === 'full' ? 'Zoom to screen' : 'Full cabinet'}
              className="cursor-pointer w-7 h-7 rounded-full inline-flex items-center justify-center text-white/72 hover:text-white hover:bg-white/[0.08] transition-colors"
            >
              <Box className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => blurAfterClick(e, onToggleCameraView)}
              aria-label={
                hud.cameraView === 'cabinet'
                  ? 'Dive into fullscreen screen view'
                  : 'Return to 3D arcade cabinet view'
              }
              title={hud.cameraView === 'cabinet' ? 'Dive in [V]' : 'Cabinet [V]'}
              className="cursor-pointer w-7 h-7 rounded-full inline-flex items-center justify-center text-white/72 hover:text-white hover:bg-white/[0.08] transition-colors"
            >
              {hud.cameraView === 'cabinet' ? (
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
