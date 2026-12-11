import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  loadCraneDatabase,
  resetCraneDatabase,
  saveCraneDatabase,
} from './data/defaultCranes';
import { DEFAULT_GROUND_WIND, SITE_PRESETS } from './data/sitePresets';
import { toast } from './endfield/fx.js';
import { useEfTheme } from './theme/scenePalette';
import { auditLiftSequence, runSimulation, solveBoomGeometry } from './engine/calculator';
import { CraneBuilderModal } from './components/modals/CraneBuilderModal';
import { LiftingPlanReportModal } from './components/modals/LiftingPlanReportModal';
import { LoadChartExplorerModal } from './components/modals/LoadChartExplorerModal';
import { Viewport3D } from './components/scene/Viewport3D';
import { LiftSequenceBar } from './components/ui/LiftSequenceBar';
import { LoadChartPanel } from './components/ui/LoadChartPanel';
import { Phase2SiteGroundPanel } from './components/ui/Phase2SiteGroundPanel';
import { SidebarControls } from './components/ui/SidebarControls';
import { StatusHeaderCards } from './components/ui/StatusHeaderCards';
import {
  CameraViewMode,
  CraneDatabase,
  CraneModel,
  GroundWindInputs,
  LiftWaypoint,
  ObstacleKind,
  ProjectSaveFile,
  SiteObstacle,
  SimulationInputs,
} from './types/crane';

export const App: React.FC = () => {
  const theme = useEfTheme();
  const [db, setDb] = useState<CraneDatabase>(() => loadCraneDatabase());
  const [viewMode, setViewMode] = useState<CameraViewMode>('3d');
  const [sidebarTab, setSidebarTab] = useState<'crane' | 'site'>('crane');

  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [isExplorerOpen, setIsExplorerOpen] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);

  const initialPreset = SITE_PRESETS[0];
  const [obstacles, setObstacles] = useState<SiteObstacle[]>(() =>
    structuredClone(initialPreset.obstacles)
  );
  const [selectedObstacleId, setSelectedObstacleId] = useState<string | null>(null);
  const [waypoints, setWaypoints] = useState<LiftWaypoint[]>(() =>
    structuredClone(initialPreset.waypoints)
  );
  const [groundWind, setGroundWind] = useState<GroundWindInputs>(() =>
    structuredClone(DEFAULT_GROUND_WIND)
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [inputs, setInputs] = useState<SimulationInputs>({
    craneId: 'liebherr_hs885',
    mainBoomLength: 29,
    cwIndex: 0,
    jibIndex: 2,
    jibOffset: 15,
    hookId: 'h30',
    workingRadius: 18,
    slewAngle: 8,
    loadElevation: 18.5,
    loadYaw: 0,
    loadLength: 5.5,
    loadWidth: 3.0,
    loadHeight: 3.2,
    loadWeight: 6.5,
    slingMode: 'length',
    slingLegs: 4,
    beamType: 'spreader',
    slingLength: 5.0,
    slingAngle: 60,
    lugInset: 0,
    riggingWeight: 0.4,
    singleLegWll: null,
  });

  const handleToggleTheme = useCallback(() => {
    const html = document.documentElement;
    const next = html.dataset.theme === 'dark' ? 'light' : 'dark';
    html.dataset.theme = next;
    try {
      localStorage.setItem('theme', next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const activeCrane = db[inputs.craneId] ?? Object.values(db)[0];

  const sim = useMemo(
    () => runSimulation(activeCrane, inputs, obstacles, groundWind),
    [activeCrane, inputs, obstacles, groundWind]
  );

  const pathAudit = useMemo(
    () => auditLiftSequence(activeCrane, inputs, waypoints, obstacles, groundWind),
    [activeCrane, inputs, waypoints, obstacles, groundWind]
  );

  const handleUpdateInputs = useCallback(
    (patch: Partial<SimulationInputs>) => {
      setInputs((prev) => {
        const next = { ...prev, ...patch };
        const crane = db[next.craneId] ?? Object.values(db)[0];
        if (!crane) return next;

        const minB = Math.min(...crane.mainBooms);
        const maxB = Math.max(...crane.mainBooms);
        let boom = !crane.isLattice
          ? Math.round(Math.max(minB, Math.min(maxB, next.mainBoomLength)) * 10) / 10
          : crane.mainBooms.includes(next.mainBoomLength)
            ? next.mainBoomLength
            : crane.mainBooms[0];
        let jib = crane.jibs[next.jibIndex] ?? crane.jibs[0];
        if (patch.cwIndex !== undefined && jib.length === 0) {
          const cw = crane.counterweights[next.cwIndex] ?? crane.counterweights[0];
          const cwChart = cw ? crane.exactCharts?.[cw.chartKey ?? String(cw.weight)] : undefined;
          if (cwChart && !cwChart[String(boom)]) {
            const validBooms = crane.mainBooms.filter((b) => Boolean(cwChart[String(b)]));
            if (validBooms.length > 0) {
              boom = validBooms.reduce((best, cur) =>
                Math.abs(cur - boom) < Math.abs(best - boom) ? cur : best
              );
            }
          }
        }
        if (jib.maxMainBoom && boom > jib.maxMainBoom) {
          jib = crane.jibs[0];
          next.jibIndex = 0;
        }
        const offset = jib.offsets.includes(next.jibOffset)
          ? next.jibOffset
          : jib.offsets[0] ?? 0;

        const bounds = solveBoomGeometry(crane, boom, jib.length, offset);
        next.mainBoomLength = boom;
        next.jibOffset = offset;
        next.workingRadius = Math.max(
          bounds.minRadius,
          Math.min(bounds.maxRadius, next.workingRadius)
        );
        return next;
      });
    },
    [db]
  );

  const handleSelectCrane = useCallback(
    (newCraneId: string) => {
      const nextCrane = db[newCraneId];
      if (!nextCrane) return;
      const midBoom =
        nextCrane.mainBooms[Math.min(2, nextCrane.mainBooms.length - 1)] ??
        nextCrane.mainBooms[0];
      const defaultJib = nextCrane.jibs[0];
      const bounds = solveBoomGeometry(
        nextCrane,
        midBoom,
        defaultJib.length,
        defaultJib.offsets[0] ?? 0
      );
      const safeRadius = Math.max(
        bounds.minRadius,
        Math.min(
          bounds.maxRadius,
          Math.round(((bounds.minRadius + bounds.maxRadius) * 0.42) * 2) / 2
        )
      );

      if (!nextCrane.isLattice) {
        const sortedB = [...nextCrane.mainBooms].sort((a, b) => a - b);
        const minB = sortedB[0];
        const maxB = sortedB[sortedB.length - 1];
        const pickB = sortedB[1] ?? minB;
        const viaB = midBoom;
        const setB = Math.round((viaB + (maxB - viaB) * 0.6) * 10) / 10;
        setWaypoints((prev) =>
          prev.map((w) => ({
            ...w,
            boomLength:
              w.boomLength !== undefined && w.boomLength >= minB && w.boomLength <= maxB
                ? w.boomLength
                : w.id === 'pick'
                  ? pickB
                  : w.id === 'via'
                    ? viaB
                    : setB,
          }))
        );
      }

      setInputs((prev) => ({
        ...prev,
        craneId: nextCrane.id,
        mainBoomLength: midBoom,
        cwIndex: 0,
        jibIndex: 0,
        jibOffset: defaultJib.offsets[0] ?? 0,
        hookId: nextCrane.hooks[0]?.id ?? '',
        workingRadius: safeRadius,
        loadElevation: Math.min(
          prev.loadElevation,
          Math.max(4, Math.floor(bounds.sheaveHeight * 0.4))
        ),
      }));
    },
    [db]
  );

  const handleAddObstacle = useCallback((kind: ObstacleKind) => {
    const id = `obs_${Date.now().toString().slice(-4)}`;
    const defaults: Record<ObstacleKind, Omit<SiteObstacle, 'id'>> = {
      building: {
        kind: 'building',
        name: '結構建築物',
        x: 16,
        z: -8,
        length: 6,
        width: 8,
        height: 12,
        rotationDeg: 0,
        safetyBuffer: 0,
      },
      wall: {
        kind: 'wall',
        name: '工地邊界圍牆',
        x: 11,
        z: 6,
        length: 0.8,
        width: 14,
        height: 3.5,
        rotationDeg: 0,
        safetyBuffer: 0,
      },
      powerline: {
        kind: 'powerline',
        name: '架空高壓電線',
        x: 24,
        z: 10,
        length: 0.6,
        width: 28,
        height: 22,
        rotationDeg: 25,
        safetyBuffer: 3.5,
      },
      excavation: {
        kind: 'excavation',
        name: '地庫開挖深坑',
        x: 20,
        z: 0,
        length: 10,
        width: 12,
        height: 8.0,
        rotationDeg: 0,
        safetyBuffer: 0,
      },
    };
    const newObs: SiteObstacle = { id, ...defaults[kind] };
    setObstacles((prev) => [...prev, newObs]);
    setSelectedObstacleId(id);
  }, []);

  const handleUpdateObstacle = useCallback((id: string, patch: Partial<SiteObstacle>) => {
    setObstacles((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch } : o)));
  }, []);

  const handleMoveObstacle = useCallback((id: string, x: number, z: number) => {
    setObstacles((prev) => prev.map((o) => (o.id === id ? { ...o, x, z } : o)));
  }, []);

  const handleDeleteObstacle = useCallback((id: string) => {
    setObstacles((prev) => prev.filter((o) => o.id !== id));
    setSelectedObstacleId((cur) => (cur === id ? null : cur));
  }, []);

  const handleApplySitePreset = useCallback(
    (
      newObs: SiteObstacle[],
      newWps: LiftWaypoint[],
      inputsPatch?: Partial<SimulationInputs>,
      groundWindPatch?: Partial<GroundWindInputs>
    ) => {
      setObstacles(newObs);
      setSelectedObstacleId(newObs[0]?.id ?? null);
      setWaypoints(newWps);
      if (groundWindPatch) {
        setGroundWind((prev) => ({ ...prev, ...groundWindPatch }));
      }
      if (inputsPatch) {
        handleUpdateInputs(inputsPatch);
      } else {
        const via = newWps.find((w) => w.id === 'via') ?? newWps[0];
        if (via) {
          handleUpdateInputs({
            workingRadius: via.radius,
            slewAngle: via.slewAngle,
            loadElevation: via.elevation,
            loadYaw: via.loadYaw,
          });
        }
      }
      toast('已套用工地場景範本。');
    },
    [handleUpdateInputs]
  );

  const handleCaptureWaypoint = useCallback(
    (wpId: 'pick' | 'via' | 'set') => {
      setWaypoints((prev) =>
        prev.map((w) =>
          w.id === wpId
            ? {
                ...w,
                radius: sim.clampedRadius,
                slewAngle: inputs.slewAngle,
                elevation: inputs.loadElevation,
                loadYaw: inputs.loadYaw,
                ...(!activeCrane.isLattice ? { boomLength: inputs.mainBoomLength } : {}),
              }
            : w
        )
      );
      toast(
        !activeCrane.isLattice
          ? `已將當前位置與伸縮臂長 (${inputs.mainBoomLength.toFixed(1)}m) 寫入路徑節點。`
          : '已將當前位置寫入路徑節點。'
      );
    },
    [
      sim.clampedRadius,
      inputs.slewAngle,
      inputs.loadElevation,
      inputs.loadYaw,
      inputs.mainBoomLength,
      activeCrane.isLattice,
    ]
  );

  const handleUpdateGroundWind = useCallback((patch: Partial<GroundWindInputs>) => {
    setGroundWind((prev) => ({ ...prev, ...patch }));
  }, []);

  const captureSnapshotDataUrl = useCallback((): string | null => {
    if (!canvasRef.current) return null;
    try {
      return canvasRef.current.toDataURL('image/png');
    } catch {
      return null;
    }
  }, []);

  const handleQuickSnapshotPng = useCallback(() => {
    const url = captureSnapshotDataUrl();
    if (!url) return;
    const a = document.createElement('a');
    const today = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `3d_crane_sim_${sim.crane.id}_R${sim.clampedRadius}m_${today}.png`;
    a.click();
    toast('已匯出 3D 視窗截圖。');
  }, [captureSnapshotDataUrl, sim.crane.id, sim.clampedRadius]);

  const handleExportProjectJson = useCallback(() => {
    const payload: ProjectSaveFile = {
      version: '2.0',
      savedAt: new Date().toISOString(),
      inputs,
      obstacles,
      waypoints,
      groundWind,
    };
    const dataStr =
      'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(payload, null, 2));
    const a = document.createElement('a');
    a.href = dataStr;
    a.download = `lifting_plan_project_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  }, [inputs, obstacles, waypoints, groundWind]);

  const handleImportProjectJson = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as ProjectSaveFile;
        if (parsed && parsed.inputs) {
          setInputs(parsed.inputs);
          if (Array.isArray(parsed.obstacles)) setObstacles(parsed.obstacles);
          if (Array.isArray(parsed.waypoints)) setWaypoints(parsed.waypoints);
          if (parsed.groundWind) setGroundWind(parsed.groundWind);
        }
      } catch (err) {
        console.error('Invalid project JSON:', err);
      }
    };
    reader.readAsText(file);
  }, []);

  const handleSaveCrane = (crane: CraneModel) => {
    const nextDb = { ...db, [crane.id]: crane };
    setDb(nextDb);
    saveCraneDatabase(nextDb);
    handleSelectCrane(crane.id);
  };

  const handleDeleteCrane = (craneId: string) => {
    if (Object.keys(db).length <= 1) return;
    const nextDb = { ...db };
    delete nextDb[craneId];
    setDb(nextDb);
    saveCraneDatabase(nextDb);
    if (inputs.craneId === craneId) {
      handleSelectCrane(Object.keys(nextDb)[0]);
    }
  };

  const handleImportDb = (newDb: CraneDatabase) => {
    setDb(newDb);
    saveCraneDatabase(newDb);
    const firstId = Object.keys(newDb)[0];
    if (firstId) handleSelectCrane(firstId);
  };

  const handleResetFactory = () => {
    const fresh = resetCraneDatabase();
    setDb(fresh);
    handleSelectCrane('liebherr_hs885');
  };

  const anyModalOpen = isBuilderOpen || isExplorerOpen || isReportOpen;

  return (
    <div>
      {/* Top 3px Three-Colour Strip (strictly only at top of page) */}
      <div className="ef-tri" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>

      {/* Dark Console Command Bar */}
      <header className="ef-cmdbar">
        <a className="brand" href="#top" onClick={(e) => e.preventDefault()}>
          <span className="seal" aria-hidden="true">
            C
          </span>
          <span className="word">
            3D 吊運計劃台
            <small>CRANE LIFT PLANNER</small>
          </span>
        </a>

        <nav aria-label="作業分區">
          <button
            type="button"
            aria-current={sidebarTab === 'crane' ? 'page' : undefined}
            onClick={() => setSidebarTab('crane')}
          >
            吊機與索具
            <small>Crane & Rigging</small>
          </button>
          <button
            type="button"
            aria-current={sidebarTab === 'site' ? 'page' : undefined}
            onClick={() => setSidebarTab('site')}
          >
            工地與地壓
            <small>Site & Bearing</small>
            {obstacles.length > 0 && <span className="count">{obstacles.length}</span>}
          </button>
        </nav>

        <div className="util">
          <button
            type="button"
            className="ef-btn small"
            onClick={() => setIsBuilderOpen(true)}
          >
            吊機庫 ({Object.keys(db).length})
          </button>
          <button
            type="button"
            className="ef-btn small"
            onClick={() => setIsExplorerOpen(true)}
          >
            負載總表
          </button>
          <button
            type="button"
            className="ef-btn small"
            aria-pressed={theme === 'dark'}
            onClick={handleToggleTheme}
          >
            {theme === 'dark' ? '淺色' : '深色'}
          </button>
          <button
            type="button"
            className="ef-btn small go"
            onClick={() => setIsReportOpen(true)}
          >
            吊運計劃書
          </button>
        </div>
      </header>

      {/* Main Console Workspace */}
      <main className="app-main" id="top">
        <div className="app-side">
          {sidebarTab === 'crane' ? (
            <SidebarControls
              db={db}
              inputs={inputs}
              sim={sim}
              onUpdate={handleUpdateInputs}
              onSelectCrane={handleSelectCrane}
            />
          ) : (
            <Phase2SiteGroundPanel
              sim={sim}
              obstacles={obstacles}
              selectedObstacleId={selectedObstacleId}
              groundWind={groundWind}
              onSelectObstacle={setSelectedObstacleId}
              onAddObstacle={handleAddObstacle}
              onUpdateObstacle={handleUpdateObstacle}
              onDeleteObstacle={handleDeleteObstacle}
              onApplyPreset={handleApplySitePreset}
              onUpdateGroundWind={handleUpdateGroundWind}
            />
          )}
        </div>

        <div className="app-work">
          <StatusHeaderCards
            sim={sim}
            loadWeight={inputs.loadWeight}
            riggingWeight={inputs.riggingWeight}
            groundWindInputs={groundWind}
          />

          <Viewport3D
            sim={sim}
            inputs={inputs}
            obstacles={obstacles}
            selectedObstacleId={selectedObstacleId}
            waypoints={waypoints}
            pathAudit={pathAudit}
            groundWindInputs={groundWind}
            viewMode={viewMode}
            hideHtmlLabels={anyModalOpen}
            onViewModeChange={setViewMode}
            onUpdateInputs={handleUpdateInputs}
            onSelectObstacle={(id) => {
              setSelectedObstacleId(id);
              if (id) setSidebarTab('site');
            }}
            onMoveObstacle={handleMoveObstacle}
            onCanvasReady={(el) => {
              canvasRef.current = el;
            }}
            onQuickSnapshotPng={handleQuickSnapshotPng}
          />

          <LiftSequenceBar
            waypoints={waypoints}
            pathAudit={pathAudit}
            inputs={inputs}
            isTelescopic={!activeCrane.isLattice}
            onScrubPose={handleUpdateInputs}
            onCaptureCurrentToWaypoint={handleCaptureWaypoint}
          />

          <LoadChartPanel
            sim={sim}
            inputs={inputs}
            onUpdateInputs={handleUpdateInputs}
          />
        </div>
      </main>

      {/* Native Dialog Modals */}
      <CraneBuilderModal
        isOpen={isBuilderOpen}
        onClose={() => setIsBuilderOpen(false)}
        db={db}
        activeCraneId={sim.crane.id}
        onSaveCrane={handleSaveCrane}
        onDeleteCrane={handleDeleteCrane}
        onImportDb={handleImportDb}
        onResetFactory={handleResetFactory}
      />

      <LoadChartExplorerModal
        isOpen={isExplorerOpen}
        onClose={() => setIsExplorerOpen(false)}
        db={db}
        sim={sim}
        inputs={inputs}
        onApplySelection={(patch, cId) => {
          if (cId !== inputs.craneId) {
            handleSelectCrane(cId);
          }
          handleUpdateInputs({ ...patch, craneId: cId });
        }}
      />

      <LiftingPlanReportModal
        isOpen={isReportOpen}
        onClose={() => setIsReportOpen(false)}
        sim={sim}
        inputs={inputs}
        obstacles={obstacles}
        waypoints={waypoints}
        pathAudit={pathAudit}
        groundWind={groundWind}
        onUpdateGroundWind={handleUpdateGroundWind}
        captureSnapshotDataUrl={captureSnapshotDataUrl}
        onExportProjectJson={handleExportProjectJson}
        onImportProjectJson={handleImportProjectJson}
      />
    </div>
  );
};

export default App;
