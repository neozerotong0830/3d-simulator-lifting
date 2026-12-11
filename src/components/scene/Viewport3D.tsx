import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { Grid, OrbitControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei';
import * as THREE from 'three';
import {
  CameraViewMode,
  GroundWindInputs,
  LiftWaypoint,
  PathAuditSummary,
  SiteObstacle,
  SimulationInputs,
  SimulationResult,
} from '../../types/crane';
import {
  paletteFor,
  ScenePaletteProvider,
  useEfTheme,
} from '../../theme/scenePalette';
import { CraneModel3D } from './CraneModel3D';
import { EngineeringOverlays3D } from './EngineeringOverlays3D';
import { SiteEnvironment3D } from './SiteEnvironment3D';

interface Viewport3DProps {
  sim: SimulationResult;
  inputs: SimulationInputs;
  obstacles: SiteObstacle[];
  selectedObstacleId: string | null;
  waypoints: LiftWaypoint[];
  pathAudit: PathAuditSummary;
  groundWindInputs: GroundWindInputs;
  viewMode: CameraViewMode;
  hideHtmlLabels?: boolean;
  onViewModeChange: (mode: CameraViewMode) => void;
  onUpdateInputs: (patch: Partial<SimulationInputs>) => void;
  onSelectObstacle: (id: string | null) => void;
  onMoveObstacle: (id: string, x: number, z: number) => void;
  onCanvasReady?: (canvasEl: HTMLCanvasElement | null) => void;
  onQuickSnapshotPng?: () => void;
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

const SceneController: React.FC<{
  sim: SimulationResult;
  inputs: SimulationInputs;
  viewMode: CameraViewMode;
  resetSeed: number;
  isDraggingLoad: boolean;
  isDraggingBoomTip: boolean;
  draggingObstacleId: string | null;
  onEndDrag: () => void;
  onUpdateInputs: (patch: Partial<SimulationInputs>) => void;
  onMoveObstacle: (id: string, x: number, z: number) => void;
  dragModeRef: React.MutableRefObject<'horizontal' | 'vertical'>;
  onCanvasReady?: (canvasEl: HTMLCanvasElement | null) => void;
}> = ({
  sim,
  inputs,
  viewMode,
  resetSeed,
  isDraggingLoad,
  isDraggingBoomTip,
  draggingObstacleId,
  onEndDrag,
  onUpdateInputs,
  onMoveObstacle,
  dragModeRef,
  onCanvasReady,
}) => {
  const controlsRef = useRef<any>(null);
  const { camera, gl } = useThree();
  const slewRad = inputs.slewAngle * DEG2RAD;

  useEffect(() => {
    onCanvasReady?.(gl.domElement);
  }, [gl.domElement, onCanvasReady]);

  useEffect(() => {
    const fullHeight = Math.max(22, sim.sheaveHeight + 5);
    const midH = fullHeight * 0.48;
    const midR = sim.clampedRadius * 0.45;
    const targetX = midR * Math.cos(slewRad);
    const targetZ = midR * Math.sin(slewRad);
    const span = Math.max(46, fullHeight * 1.38, (sim.clampedRadius + sim.crane.tailSwing) * 1.45);

    if (viewMode === '3d') {
      camera.up.set(0, 1, 0);
      camera.position.set(
        targetX + span * 0.96 * Math.cos(slewRad + 0.98),
        midH + span * 0.32,
        targetZ + span * 0.96 * Math.sin(slewRad + 0.98)
      );
    } else if (viewMode === 'side') {
      const normalX = -Math.sin(slewRad);
      const normalZ = Math.cos(slewRad);
      camera.up.set(0, 1, 0);
      camera.position.set(targetX + normalX * 150, midH, targetZ + normalZ * 150);
      if ('zoom' in camera) {
        (camera as THREE.OrthographicCamera).zoom = Math.max(4.2, 440 / span);
        camera.updateProjectionMatrix();
      }
    } else if (viewMode === 'plan') {
      const planSpan = Math.max(45, sim.maxRadius * 1.38);
      camera.up.set(0, 0, -1);
      camera.position.set(targetX * 0.45, 160, targetZ * 0.45);
      if ('zoom' in camera) {
        (camera as THREE.OrthographicCamera).zoom = Math.max(4.0, 370 / planSpan);
        camera.updateProjectionMatrix();
      }
    }

    if (controlsRef.current) {
      controlsRef.current.target.set(
        viewMode === 'plan' ? targetX * 0.45 : targetX,
        viewMode === 'plan' ? 0 : midH,
        viewMode === 'plan' ? targetZ * 0.45 : targetZ
      );
      controlsRef.current.update();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, sim.crane.id, resetSeed, camera]);

  useEffect(() => {
    if (!isDraggingLoad && !isDraggingBoomTip && !draggingObstacleId) return;

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hitPoint = new THREE.Vector3();

    const handlePointerMove = (ev: PointerEvent) => {
      const rect = gl.domElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);

      if (isDraggingBoomTip && !sim.crane.isLattice) {
        const currentSlewRad = inputs.slewAngle * DEG2RAD;
        const planeNormal = new THREE.Vector3(
          -Math.sin(currentSlewRad),
          0,
          Math.cos(currentSlewRad)
        );
        const boomPlane = new THREE.Plane(planeNormal, 0);
        if (raycaster.ray.intersectPlane(boomPlane, hitPoint)) {
          const radialDist =
            hitPoint.x * Math.cos(currentSlewRad) + hitPoint.z * Math.sin(currentSlewRad);
          const dx = radialDist - sim.crane.pivotOffsetX;
          const dy = hitPoint.y - sim.crane.pivotHeightY;
          const rawLen = Math.hypot(dx, dy);
          const minB = Math.min(...sim.crane.mainBooms);
          const maxB = Math.max(...sim.crane.mainBooms);
          const nextLen = Math.round(Math.max(minB, Math.min(maxB, rawLen)) * 10) / 10;
          onUpdateInputs({ mainBoomLength: nextLen });
        }
        return;
      }

      if (draggingObstacleId) {
        const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
        if (raycaster.ray.intersectPlane(groundPlane, hitPoint)) {
          const snapX = Math.round(hitPoint.x * 2) / 2;
          const snapZ = Math.round(hitPoint.z * 2) / 2;
          onMoveObstacle(draggingObstacleId, snapX, snapZ);
        }
        return;
      }

      const currentSlewRad = inputs.slewAngle * DEG2RAD;
      const useVerticalBoomPlane =
        viewMode === 'side' || ev.shiftKey || dragModeRef.current === 'vertical';

      if (useVerticalBoomPlane) {
        const planeNormal = new THREE.Vector3(
          -Math.sin(currentSlewRad),
          0,
          Math.cos(currentSlewRad)
        );
        const boomPlane = new THREE.Plane(planeNormal, 0);
        if (raycaster.ray.intersectPlane(boomPlane, hitPoint)) {
          const radialDist =
            hitPoint.x * Math.cos(currentSlewRad) + hitPoint.z * Math.sin(currentSlewRad);
          const clampedR = Math.max(
            sim.minRadius,
            Math.min(sim.maxRadius, Math.round(radialDist * 2) / 2)
          );
          const newBottomH = Math.max(
            -25,
            Math.min(
              Math.max(5, sim.sheaveHeight - 2),
              Math.round((hitPoint.y - inputs.loadHeight / 2) * 2) / 2
            )
          );
          onUpdateInputs({
            workingRadius: clampedR,
            loadElevation: newBottomH,
          });
        }
      } else {
        const loadCenterY = sim.loadBottomElevation + inputs.loadHeight / 2;
        const horizPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -loadCenterY);
        if (raycaster.ray.intersectPlane(horizPlane, hitPoint)) {
          const dist = Math.hypot(hitPoint.x, hitPoint.z);
          const clampedR = Math.max(
            sim.minRadius,
            Math.min(sim.maxRadius, Math.round(dist * 2) / 2)
          );
          const rawSlew = Math.atan2(hitPoint.z, hitPoint.x) * RAD2DEG;
          const roundedSlew = Math.round(rawSlew);
          onUpdateInputs({
            workingRadius: clampedR,
            slewAngle: roundedSlew,
          });
        }
      }
    };

    const handlePointerUp = () => {
      document.body.style.cursor = 'auto';
      onEndDrag();
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [
    isDraggingLoad,
    isDraggingBoomTip,
    draggingObstacleId,
    camera,
    gl,
    viewMode,
    inputs.slewAngle,
    inputs.loadHeight,
    sim.crane,
    sim.minRadius,
    sim.maxRadius,
    sim.sheaveHeight,
    sim.loadBottomElevation,
    onUpdateInputs,
    onMoveObstacle,
    onEndDrag,
    dragModeRef,
  ]);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={!isDraggingLoad && !isDraggingBoomTip && !draggingObstacleId}
      enableRotate={viewMode === '3d'}
      enableDamping
      dampingFactor={0.08}
      maxPolarAngle={viewMode === '3d' ? Math.PI * 0.495 : Math.PI}
      minDistance={8}
      maxDistance={280}
    />
  );
};

export const Viewport3D: React.FC<Viewport3DProps> = ({
  sim,
  inputs,
  obstacles,
  selectedObstacleId,
  waypoints,
  pathAudit,
  groundWindInputs,
  viewMode,
  hideHtmlLabels = false,
  onViewModeChange,
  onUpdateInputs,
  onSelectObstacle,
  onMoveObstacle,
  onCanvasReady,
  onQuickSnapshotPng,
}) => {
  const theme = useEfTheme();
  const palette = paletteFor(theme);

  const [showEnvelope, setShowEnvelope] = useState(true);
  const [showLiftPath, setShowLiftPath] = useState(true);
  const [showGroundPressure, setShowGroundPressure] = useState(false);
  const [showLabels, setShowLabels] = useState(false);
  const [showTelemetry, setShowTelemetry] = useState(true);
  const [resetSeed, setResetSeed] = useState(0);
  const [isDraggingLoad, setIsDraggingLoad] = useState(false);
  const [isDraggingBoomTip, setIsDraggingBoomTip] = useState(false);
  const [draggingObstacleId, setDraggingObstacleId] = useState<string | null>(null);
  const dragModeRef = useRef<'horizontal' | 'vertical'>('horizontal');

  const handleLoadPointerDown = useCallback((e: any) => {
    e.stopPropagation();
    dragModeRef.current = e.nativeEvent?.shiftKey ? 'vertical' : 'horizontal';
    document.body.style.cursor = 'grabbing';
    setIsDraggingLoad(true);
  }, []);

  const handleBoomTipPointerDown = useCallback((e: any) => {
    e.stopPropagation();
    document.body.style.cursor = 'grabbing';
    setIsDraggingBoomTip(true);
  }, []);

  const handleObstaclePointerDown = useCallback(
    (e: any, obstacleId: string) => {
      e.stopPropagation();
      onSelectObstacle(obstacleId);
      document.body.style.cursor = 'grabbing';
      setDraggingObstacleId(obstacleId);
    },
    [onSelectObstacle]
  );

  const handleEndDrag = useCallback(() => {
    setIsDraggingLoad(false);
    setIsDraggingBoomTip(false);
    setDraggingObstacleId(null);
  }, []);

  return (
    <section className="ef-panel stage" aria-label="3D 空間吊運視窗">
      {/* Top Toolbar */}
      <div className="stage-tools">
        <div className="group">
          <div className="ef-pair">
            <span className="ef-eyebrow slash">SPATIAL VIEWPORT</span>
            <strong>空間吊運與防撞視窗</strong>
          </div>

          {/* Segmented Camera Mode Selector (Endfield rule: current segment is ink/paper, not yellow) */}
          <div className="ef-seg sm" role="radiogroup" aria-label="視角切換">
            {(
              [
                { id: '3d', label: '3D 透視' },
                { id: 'side', label: '正交側視' },
                { id: 'plan', label: '正交俯視' },
              ] as { id: CameraViewMode; label: string }[]
            ).map((m) => (
              <label key={m.id}>
                <input
                  type="radio"
                  name="camView"
                  checked={viewMode === m.id}
                  onChange={() => onViewModeChange(m.id)}
                />
                <span>{m.label}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="group">
          <button
            type="button"
            className="ef-chip"
            aria-pressed={showEnvelope}
            onClick={() => setShowEnvelope((v) => !v)}
          >
            雙淨空線
          </button>
          <button
            type="button"
            className="ef-chip"
            aria-pressed={showLiftPath}
            onClick={() => setShowLiftPath((v) => !v)}
          >
            吊運軌跡
          </button>
          <button
            type="button"
            className="ef-chip"
            aria-pressed={showGroundPressure}
            onClick={() => setShowGroundPressure((v) => !v)}
          >
            支腿地壓
          </button>
          <button
            type="button"
            className="ef-chip"
            aria-pressed={showLabels}
            onClick={() => setShowLabels((v) => !v)}
            title="切換 3D 圖面微縮標註（關閉時僅於滑鼠指到物件或淨距 <1m 時顯示）"
          >
            圖面標註
          </button>
          <button
            type="button"
            className="ef-chip"
            aria-pressed={showTelemetry}
            onClick={() => setShowTelemetry((v) => !v)}
          >
            讀數框
          </button>
          {onQuickSnapshotPng && (
            <button type="button" className="ef-btn small" onClick={onQuickSnapshotPng}>
              匯出截圖
            </button>
          )}
          <button
            type="button"
            className="ef-btn small"
            onClick={() => setResetSeed((s) => s + 1)}
          >
            重設視角
          </button>
        </div>
      </div>

      {/* Legend & Interaction Note */}
      <div className="stage-legend ef-field">
        <div className="keys">
          <span>
            <i className="sw steel" aria-hidden="true" />
            主臂 {sim.crane.boomWidth}m
          </span>
          {sim.jib.length > 0 && (
            <span>
              <i className="sw mid" aria-hidden="true" />
              副臂 {sim.crane.jibWidth}m
            </span>
          )}
          <span>
            <i className="sw fill" aria-hidden="true" />
            工地障礙 {obstacles.length} 項
          </span>
          <span>
            <i className="sw signal" aria-hidden="true" />
            當前作業與臨界提示
          </span>
          <span>
            <i className="sw line" aria-hidden="true" />
            最短淨距與吊運軌跡
          </span>
        </div>
        <span>
          拖曳貨物調整半徑與迴轉角 │ 按住 Shift 拖曳貨物調整高度
          {!sim.crane.isLattice ? ' │ 拖曳伸縮臂頭調整臂長' : ' │ 拖曳障礙物調整座標'}
        </span>
      </div>

      {/* Three.js WebGL Stage */}
      <div className="stage-canvas">
        <Canvas shadows dpr={[1, 2]} gl={{ preserveDrawingBuffer: true }}>
          <ScenePaletteProvider palette={palette}>
            <color attach="background" args={[palette.bg]} />
            <fog attach="fog" args={[palette.fog, 125, 290]} />

            {viewMode === '3d' ? (
              <PerspectiveCamera makeDefault fov={45} near={0.3} far={650} />
            ) : (
              <OrthographicCamera makeDefault near={-350} far={650} />
            )}

            <ambientLight intensity={palette.theme === 'dark' ? 0.8 : 1.05} />
            <directionalLight
              position={[45, 70, 35]}
              intensity={palette.theme === 'dark' ? 1.15 : 0.95}
              castShadow
              shadow-mapSize-width={1024}
              shadow-mapSize-height={1024}
            />
            <directionalLight position={[-35, 30, -30]} intensity={0.35} />

            <Grid
              position={[20, 0, 0]}
              args={[180, 180]}
              cellSize={2}
              cellThickness={0.5}
              cellColor={palette.gridCell}
              sectionSize={10}
              sectionThickness={1}
              sectionColor={palette.gridSection}
              fadeDistance={165}
              fadeStrength={1.2}
            />

            <CraneModel3D
              sim={sim}
              inputs={inputs}
              viewMode={viewMode}
              showEnvelope={showEnvelope}
              showLabels={showLabels}
              hideHtmlLabels={hideHtmlLabels}
              isDraggingLoad={isDraggingLoad}
              isDraggingBoomTip={isDraggingBoomTip}
              onLoadPointerDown={handleLoadPointerDown}
              onBoomTipPointerDown={handleBoomTipPointerDown}
            />

            <SiteEnvironment3D
              sim={sim}
              inputs={inputs}
              obstacles={obstacles}
              selectedObstacleId={selectedObstacleId}
              waypoints={waypoints}
              pathAudit={pathAudit}
              groundWindInputs={groundWindInputs}
              viewMode={viewMode}
              showLiftPath={showLiftPath}
              showGroundPressure={showGroundPressure}
              showLabels={showLabels}
              hideHtmlLabels={hideHtmlLabels}
              onObstaclePointerDown={handleObstaclePointerDown}
            />

            <EngineeringOverlays3D
              sim={sim}
              inputs={inputs}
              viewMode={viewMode}
              showEnvelope={showEnvelope}
              showLabels={showLabels}
              hideHtmlLabels={hideHtmlLabels}
            />

            <SceneController
              sim={sim}
              inputs={inputs}
              viewMode={viewMode}
              resetSeed={resetSeed}
              isDraggingLoad={isDraggingLoad}
              isDraggingBoomTip={isDraggingBoomTip}
              draggingObstacleId={draggingObstacleId}
              onEndDrag={handleEndDrag}
              onUpdateInputs={onUpdateInputs}
              onMoveObstacle={onMoveObstacle}
              dragModeRef={dragModeRef}
              onCanvasReady={onCanvasReady}
            />
          </ScenePaletteProvider>
        </Canvas>

        {/* Bottom-Left 3D Telescopic Boom Control HUD (Telescopic cranes only) */}
        {!sim.crane.isLattice && (() => {
          const minB = Math.min(...sim.crane.mainBooms);
          const maxB = Math.max(...sim.crane.mainBooms);
          const isExact = sim.crane.mainBooms.some((b) => Math.abs(b - inputs.mainBoomLength) < 0.05);
          const nextTabBoom =
            sim.crane.mainBooms.find((b) => b >= inputs.mainBoomLength) ?? maxB;
          return (
            <div className="tele-hud" aria-label="3D 伸縮臂長控制">
              <div className="tele-hud-head">
                <span className="tele-hud-title">// 伸縮臂長 TELESCOPIC BOOM</span>
                <span className="tele-hud-val">
                  <strong>{inputs.mainBoomLength.toFixed(1)} m</strong>
                  {!isExact && <em>（依 {nextTabBoom}m 表保守計）</em>}
                </span>
              </div>
              <input
                type="range"
                className="ef-range tele-hud-range"
                min={minB}
                max={maxB}
                step={0.1}
                value={inputs.mainBoomLength}
                onChange={(e) =>
                  onUpdateInputs({ mainBoomLength: parseFloat(e.target.value) })
                }
              />
              <div className="tele-hud-presets">
                {sim.crane.mainBooms.map((b) => {
                  const active = Math.abs(b - inputs.mainBoomLength) < 0.05;
                  return (
                    <button
                      key={b}
                      type="button"
                      className={`tele-pill ${active ? 'active' : ''}`}
                      onClick={() => onUpdateInputs({ mainBoomLength: b })}
                    >
                      {b}m
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* Top-Right Telemetry Plate */}
        {showTelemetry && (
          <aside className="hud" aria-label="即時幾何讀數">
            <h3>
              <span>
                {sim.crane.brand}{' '}
                {sim.crane.name.split('(')[0].replace(sim.crane.brand, '').trim()}
              </span>
              <span className="ef-state">
                {sim.jib.length > 0 ? `副臂 ${sim.jib.length}m` : '單主臂'}
              </span>
            </h3>
            <ul className="ef-ledger">
              <li>
                <span>半徑 / 迴轉角</span>
                <span className="ef-field">
                  {sim.clampedRadius.toFixed(1)} m / {inputs.slewAngle}°
                </span>
              </li>
              <li>
                <span>主臂 / 副臂仰角</span>
                <span className="ef-field">
                  {sim.mainBoomAngleDeg.toFixed(1)}°
                  {sim.jib.length > 0 ? ` / ${sim.jibAngleDeg.toFixed(1)}°` : ''}
                </span>
              </li>
              <li>
                <span>有效滑輪高</span>
                <span className="ef-field">{sim.sheaveHeight.toFixed(1)} m</span>
              </li>
              <li>
                <span>最大支腿地壓</span>
                <span
                  className={`ef-field ${
                    sim.groundWind.isGroundOverload || sim.groundWind.isGroundCaution ? 'warn' : ''
                  }`}
                >
                  {sim.groundWind.maxCornerTonnes.toFixed(1)} t /{' '}
                  {sim.groundWind.maxBearingKpa.toFixed(0)} kPa
                </span>
              </li>
              <li>
                <span>陣風 / 側推力</span>
                <span
                  className={`ef-field ${
                    sim.groundWind.isWindExceeded || sim.groundWind.isWindCaution ? 'warn' : ''
                  }`}
                >
                  {groundWindInputs.windSpeedMs} m/s / {sim.groundWind.windForceKn} kN
                </span>
              </li>
              <li>
                <span>吊臂最小淨空</span>
                <span
                  className={`ef-field ${
                    sim.isCollision || sim.isTightClearance ? 'warn' : ''
                  }`}
                >
                  {sim.minClearance.toFixed(2)} m
                </span>
              </li>
              <li>
                <span>工地障礙淨距</span>
                <span
                  className={`ef-field ${
                    sim.siteCheck.isSiteCollision || sim.siteCheck.isSiteCaution ? 'warn' : ''
                  }`}
                >
                  {sim.siteCheck.minSiteClearance !== null
                    ? `${sim.siteCheck.minSiteClearance.toFixed(2)} m`
                    : '無障礙'}
                </span>
              </li>
            </ul>
          </aside>
        )}
      </div>
    </section>
  );
};
