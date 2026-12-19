import React, { useState } from 'react';
import { X, Upload } from 'lucide-react';
import { formatScore } from '../game/rules';
import type { HudSnapshot } from '../game/types';

interface ModalsProps {
  hud: HudSnapshot;
  diagnosticsOpen: boolean;
  onCloseDiagnostics: () => void;
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
  onWarpSector: (sector: number) => void;
  onCancelWarp: () => void;
  onSaveInitials: (initials: string) => void;
  onJump: (target: string) => void;
  onUploadCabinetSheet: (slot: 1 | 2 | 3, file: File) => void;
}

export const Modals: React.FC<ModalsProps> = ({
  hud,
  diagnosticsOpen,
  onCloseDiagnostics,
  onResume,
  onRestart,
  onReturnTitle,
  onWarpSector,
  onCancelWarp,
  onSaveInitials,
  onJump,
  onUploadCabinetSheet,
}) => {
  const [initials, setInitials] = useState('ATR');
  const showPause = hud.shellState === 'paused' && !hud.warpOpen;
  const showGameOver = hud.shellState === 'gameover' && hud.gameover !== null;

  return (
    <>
      {/* Atlas & Diagnostics Drawer ([T]) */}
      {diagnosticsOpen && (
        <aside
          className="fixed top-14 right-4 sm:right-6 z-40 w-[292px] max-w-[calc(100vw-32px)] p-4 text-xs rounded-2xl"
          style={{
            background: 'rgba(18, 21, 28, 0.96)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.48)',
          }}
        >
          <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-white/[0.08]">
            <span className="text-[11px] font-semibold tracking-tight text-white">
              Inspector &amp; Atlas
            </span>
            <button
              type="button"
              onClick={onCloseDiagnostics}
              aria-label="Close inspector drawer"
              className="cursor-pointer text-white/55 hover:text-white p-0.5 rounded-md"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="text-[11px] text-white/50 mb-2.5">
            {hud.telemetry.isSoftwareGl ? 'Software WebGL renderer' : 'Hardware GPU · PBR'}
            {' · '}
            {hud.telemetry.webGpuAvailable ? 'WebGPU ready' : 'WebGL2'}
          </div>

          <div className="grid grid-cols-2 gap-1.5 mb-3.5 font-mono-num">
            {[
              ['FPS', String(hud.telemetry.fps)],
              ['Frame', `${hud.telemetry.frameMs.toFixed(1)} ms`],
              ['Draws', String(hud.telemetry.drawCalls)],
              ['Tris', String(hud.telemetry.triangles)],
            ].map(([label, val]) => (
              <div
                key={label}
                className="px-2.5 py-1.5 rounded-lg"
                style={{ background: 'rgba(255, 255, 255, 0.04)' }}
              >
                <div className="text-[10px] text-white/40">{label}</div>
                <div className="text-xs font-semibold text-white/90">{val}</div>
              </div>
            ))}
          </div>

          <div className="text-[10px] font-medium uppercase tracking-[0.1em] text-white/40 mb-2">
            Stages
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {[
              ['lvl1', 'S1'],
              ['lvl2', 'S2'],
              ['lvl3', 'S3'],
              ['lvl4', 'S4'],
              ['lvl5', 'S5'],
              ['lvl6', 'S6'],
              ['space', 'Tunnel'],
              ['boss', 'Boss'],
              ['doodle', 'Doodle'],
              ['crt', hud.crtEnabled ? 'CRT Off' : 'CRT On'],
              ['zap', 'Zap'],
              ['touch', hud.touchEnabled ? 'Touch Off' : 'Touch On'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => onJump(id)}
                className="cursor-pointer py-1.5 px-1 text-[11px] font-medium rounded-lg text-white/75 hover:text-white bg-white/[0.04] hover:bg-white/[0.10] border border-white/[0.08] transition-colors"
              >
                {label}
              </button>
            ))}
          </div>

          {/* 3-Sheet PBR Atlas Hot-Swap */}
          <div className="mt-3.5 pt-3 border-t border-white/[0.08]">
            <div className="text-[10px] font-medium uppercase tracking-[0.1em] text-white/40 mb-2">
              Cabinet PBR Sheets
            </div>
            <div className="flex flex-col gap-1.5">
              {(
                [
                  [1, '1 · Albedo / Normal'],
                  [2, '2 · Depth / Roughness'],
                  [3, '3 · Metallic / AO'],
                ] as const
              ).map(([slot, label]) => {
                const loaded = hud.cabinetSheetsLoaded[slot - 1];
                return (
                  <label
                    key={slot}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const file = e.dataTransfer.files?.[0];
                      if (file) onUploadCabinetSheet(slot, file);
                    }}
                    className="cursor-pointer flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-dashed border-white/[0.14] bg-white/[0.03] hover:bg-white/[0.07] text-[11px] text-white/80 transition-colors"
                  >
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Upload className="w-3 h-3 text-white/50 shrink-0" aria-hidden="true" />
                      {label}
                    </span>
                    <span
                      className={`text-[10px] font-medium ${
                        loaded ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {loaded ? 'Loaded' : 'Fallback'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) onUploadCabinetSheet(slot, file);
                        e.currentTarget.value = '';
                      }}
                    />
                  </label>
                );
              })}
            </div>
          </div>
        </aside>
      )}

      {/* Pause Modal */}
      {showPause && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(10, 12, 18, 0.72)' }}
          role="dialog"
          aria-modal="true"
          aria-label="Game paused"
        >
          <div
            className="w-full max-w-xs p-6 text-center rounded-2xl"
            style={{
              background: '#14171f',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.55)',
            }}
          >
            <h2 className="text-lg font-semibold tracking-tight text-white m-0 mb-1">
              Paused
            </h2>
            <p className="text-xs text-white/55 m-0 mb-5">
              {hud.mode === 'arena'
                ? `Sector ${hud.sector} · ${hud.redsLeft} tiles left`
                : hud.mode === 'space'
                  ? 'Space Sector'
                  : 'Doodle City'}
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={onResume}
                className="cursor-pointer rounded-full py-2.5 px-4 text-xs font-semibold text-[#111318] bg-[#f4f5f8] hover:bg-white transition-colors"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="cursor-pointer rounded-full py-2.5 px-4 text-xs font-medium text-white/80 hover:text-white bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.10] transition-colors"
              >
                Restart
              </button>
              <button
                type="button"
                onClick={onReturnTitle}
                className="cursor-pointer rounded-full py-2 px-4 text-xs font-medium text-white/55 hover:text-white transition-colors"
              >
                Title Screen
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Energy Transporter Warp Modal */}
      {hud.warpOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(10, 12, 18, 0.76)' }}
          role="dialog"
          aria-modal="true"
          aria-label="Energy Transporter sector selection"
        >
          <div
            className="w-full max-w-sm p-6 text-center rounded-2xl"
            style={{
              background: '#14171f',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.55)',
            }}
          >
            <h2 className="text-lg font-semibold tracking-tight text-white m-0 mb-1">
              Transporter
            </h2>
            <p className="text-xs text-white/55 m-0 mb-4">
              Select a destination sector (+2,000 bonus).
            </p>
            <div className="grid grid-cols-3 gap-2 mb-4">
              {[1, 2, 3, 4, 5, 6].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => onWarpSector(sec)}
                  className="cursor-pointer rounded-xl py-2.5 px-2 text-xs font-medium text-white/90 bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.10] transition-colors"
                >
                  Sector {sec}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onCancelWarp}
              className="cursor-pointer rounded-full py-2 px-5 text-xs font-medium text-white/60 hover:text-white transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Victory / Game Over Modal */}
      {showGameOver && hud.gameover && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(10, 12, 18, 0.80)' }}
          role="dialog"
          aria-modal="true"
          aria-label={hud.gameover.outcome === 'victory' ? 'Victory' : 'Game Over'}
        >
          <div
            className="w-full max-w-sm p-6 text-center rounded-2xl"
            style={{
              background: '#14171f',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.55)',
            }}
          >
            <h2 className="text-xl font-semibold tracking-tight text-white m-0 mb-1">
              {hud.gameover.outcome === 'victory' ? 'Victory' : 'Game Over'}
            </h2>
            <p className="text-xs text-white/55 m-0 mb-4">{hud.gameover.modeReached}</p>

            <div className="grid grid-cols-3 gap-2 mb-4 font-mono-num">
              {[
                ['Score', formatScore(hud.gameover.score)],
                ['Best', formatScore(hud.gameover.bestScore)],
                ['Reds', String(hud.gameover.redsCleared)],
              ].map(([label, val]) => (
                <div
                  key={label}
                  className="px-2 py-2 rounded-xl"
                  style={{ background: 'rgba(255, 255, 255, 0.04)' }}
                >
                  <div className="text-[10px] text-white/40 uppercase">{label}</div>
                  <div className="text-sm font-semibold text-white">{val}</div>
                </div>
              ))}
            </div>

            <label
              htmlFor="go-initials"
              className="block text-[10px] uppercase tracking-[0.12em] text-white/45 mb-1.5"
            >
              Initials
            </label>
            <input
              id="go-initials"
              type="text"
              maxLength={3}
              value={initials}
              onChange={(e) => setInitials(e.target.value.toUpperCase())}
              className="font-mono-num w-28 text-center text-xl font-semibold tracking-[0.28em] uppercase py-1.5 mb-3 rounded-xl bg-white/[0.05] text-white border border-white/[0.18]"
            />

            <div className="text-xs font-mono-num text-white/60 mb-4 space-y-1">
              {hud.leaderboard.map((entry, idx) => (
                <div key={`${entry.n}-${idx}`} className="flex justify-between px-6">
                  <span>
                    {idx + 1}. {entry.n}
                  </span>
                  <span className="text-white/90">{formatScore(entry.s)}</span>
                </div>
              ))}
            </div>

            <div className="flex gap-2 justify-center">
              <button
                type="button"
                data-start="true"
                onClick={() => {
                  onSaveInitials(initials);
                  onRestart();
                }}
                className="cursor-pointer rounded-full py-2.5 px-5 text-xs font-semibold text-[#111318] bg-[#f4f5f8] hover:bg-white transition-colors"
              >
                Play Again
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveInitials(initials);
                  onReturnTitle();
                }}
                className="cursor-pointer rounded-full py-2.5 px-5 text-xs font-medium text-white/75 hover:text-white bg-white/[0.05] border border-white/[0.12] transition-colors"
              >
                Title
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
