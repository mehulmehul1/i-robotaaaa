/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { Modals } from './components/Modals';
import { StudioRail } from './components/StudioRail';
import { TitleScreen } from './components/TitleScreen';
import { TouchControls } from './components/TouchControls';
import { IRobotEngine } from './game/engine';
import { BOSS_MAX_HP, DEFAULT_LEADERBOARD, DOODLE_ARTIFACTS, type HudSnapshot } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  era: 'aaa',
  mode: 'title',
  shellState: 'title',
  cameraView: 'cabinet',
  cabinetFraming: 'focus',
  cabinetSheetsLoaded: [false, false, false],
  score: 0,
  bestScore: 25000,
  sector: 1,
  sectorName: 'Twin Bridges',
  redsLeft: 0,
  redsTotal: 0,
  lives: 3,
  maxLives: 3,
  combo: 0,
  camIdx: 1,
  camLabel: '2x',
  eyeState: 'closed',
  eyeProgress: 1,
  shieldBroken: false,
  muted: false,
  crtEnabled: true,
  touchEnabled: false,
  spaceTimer: 15,
  spaceBossMode: false,
  bossHp: BOSS_MAX_HP,
  bossMaxHp: BOSS_MAX_HP,
  warpOpen: false,
  gameover: null,
  leaderboard: DEFAULT_LEADERBOARD,
  callout: { visible: false, main: '', sub: '', tone: 'cyan' },
  doodle: {
    artifactIndex: 0,
    artifactName: DOODLE_ARTIFACTS[0],
    paint: true,
    spin: true,
    timerSec: 180,
    trailCount: 0,
  },
  telemetry: {
    fps: 60,
    frameMs: 16.6,
    drawCalls: 0,
    triangles: 0,
    isSoftwareGl: false,
    webGpuAvailable: false,
  },
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<IRobotEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [engineReady, setEngineReady] = useState(false);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const engine = new IRobotEngine(mount, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__irobotEngine = engine;
    setEngineReady(true);

    const onKeyT = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'KeyT') {
        setDiagnosticsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyT);

    return () => {
      window.removeEventListener('keydown', onKeyT);
      engine.dispose();
      engineRef.current = null;
      setEngineReady(false);
    };
  }, []);

  const showDangerVignette = hud.mode === 'arena' && hud.shellState === 'playing' && hud.eyeState === 'red';

  return (
    <div className="fixed inset-0 w-full h-full overflow-hidden">
      {/* Isolated WebGL canvas host */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full" data-testid="webgl-container" />

      {/* Atmosphere & Era Wipe overlays */}
      <div className={`danger-vignette ${showDangerVignette ? 'active' : ''}`} aria-hidden="true" />
      <div className="crt-overlay" aria-hidden="true" />
      <div id="era-wipe" className="era-wipe" aria-hidden="true" />

      {/* Translucent Studio Cabinet Rail */}
      {engineReady && <StudioRail engineRef={engineRef} />}

      {/* Title Screen */}
      {hud.mode === 'title' && (
        <TitleScreen
          era={hud.era}
          cameraView={hud.cameraView}
          cabinetFraming={hud.cabinetFraming}
          muted={hud.muted}
          bestScore={hud.bestScore}
          onStartAaa={() => engineRef.current?.startGame('aaa')}
          onStartClassic={() => engineRef.current?.startGame('classic')}
          onStartDoodle={() => engineRef.current?.startDoodle()}
          onSetEra={(era) => engineRef.current?.setEra(era, true)}
          onToggleCameraView={() => engineRef.current?.toggleCameraView()}
          onToggleCabinetFraming={() => engineRef.current?.toggleCabinetFraming()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onToggleDiagnostics={() => setDiagnosticsOpen((prev) => !prev)}
        />
      )}

      {/* Active Playing / Paused HUD */}
      {hud.mode !== 'title' && (
        <GameHud
          hud={hud}
          onSetEra={(era) => engineRef.current?.setEra(era, true)}
          onToggleCameraView={() => engineRef.current?.toggleCameraView()}
          onToggleCabinetFraming={() => engineRef.current?.toggleCabinetFraming()}
          onCycleCam={() => engineRef.current?.cycleCamera()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onTogglePause={() => engineRef.current?.togglePause()}
          onToggleDiagnostics={() => setDiagnosticsOpen((prev) => !prev)}
          onReturnTitle={() => {
            setDiagnosticsOpen(false);
            engineRef.current?.returnToTitle();
          }}
          onDoodleNext={() => engineRef.current?.nextDoodleArtifact()}
          onDoodleTogglePaint={() => engineRef.current?.toggleDoodlePaint()}
          onDoodleToggleSpin={() => engineRef.current?.toggleDoodleSpin()}
          onDoodleClear={() => engineRef.current?.clearDoodleTrails()}
          onDoodleResetView={() => engineRef.current?.resetDoodleCamera()}
        />
      )}

      {/* Modals & Optional Diagnostics Drawer */}
      <Modals
        hud={hud}
        diagnosticsOpen={diagnosticsOpen}
        onCloseDiagnostics={() => setDiagnosticsOpen(false)}
        onResume={() => engineRef.current?.togglePause()}
        onRestart={() => engineRef.current?.restartCurrentRun()}
        onReturnTitle={() => {
          setDiagnosticsOpen(false);
          engineRef.current?.returnToTitle();
        }}
        onWarpSector={(sec) => engineRef.current?.warpToSector(sec)}
        onCancelWarp={() => engineRef.current?.closeWarpModal()}
        onSaveInitials={(initials) => engineRef.current?.saveHighScoreInitials(initials)}
        onJump={(target) => {
          setDiagnosticsOpen(false);
          engineRef.current?.jumpToTarget(target);
        }}
        onUploadCabinetSheet={(slot, file) => {
          void engineRef.current?.hotSwapCabinetSheet(slot, file);
        }}
      />

      {/* Responsive Touch Controls */}
      <TouchControls
        visible={hud.touchEnabled && hud.shellState === 'playing' && hud.mode !== 'title'}
        onMove={(x, y) => engineRef.current?.setTouchMove(x, y)}
        onJump={() => engineRef.current?.triggerTouchJump()}
        onFireChange={(active) => engineRef.current?.setTouchFire(active)}
      />
    </div>
  );
}
