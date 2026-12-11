import React from 'react';
import { SITE_PRESETS, SOIL_PRESETS } from '../../data/sitePresets';
import {
  GroundWindInputs,
  LiftWaypoint,
  ObstacleKind,
  SiteObstacle,
  SimulationInputs,
  SimulationResult,
} from '../../types/crane';

interface Phase2SiteGroundPanelProps {
  sim: SimulationResult;
  obstacles: SiteObstacle[];
  selectedObstacleId: string | null;
  groundWind: GroundWindInputs;
  onSelectObstacle: (id: string | null) => void;
  onAddObstacle: (kind: ObstacleKind) => void;
  onUpdateObstacle: (id: string, patch: Partial<SiteObstacle>) => void;
  onDeleteObstacle: (id: string) => void;
  onApplyPreset: (
    obstacles: SiteObstacle[],
    waypoints: LiftWaypoint[],
    inputsPatch?: Partial<SimulationInputs>,
    groundWindPatch?: Partial<GroundWindInputs>
  ) => void;
  onUpdateGroundWind: (patch: Partial<GroundWindInputs>) => void;
}

export const Phase2SiteGroundPanel: React.FC<Phase2SiteGroundPanelProps> = ({
  sim,
  obstacles,
  selectedObstacleId,
  groundWind,
  onSelectObstacle,
  onAddObstacle,
  onUpdateObstacle,
  onDeleteObstacle,
  onApplyPreset,
  onUpdateGroundWind,
}) => {
  const selectedObs = obstacles.find((o) => o.id === selectedObstacleId) ?? obstacles[0] ?? null;

  return (
    <div className="stack ef-form">
      {/* ==================== 01. SITE PRESETS ==================== */}
      <section className="ef-panel">
        <header className="sec-head">
          <div className="ef-pair">
            <span className="ef-eyebrow slash">01 / SITE PRESETS</span>
            <h2>工地場景範本</h2>
          </div>
          <span className="ef-field">{SITE_PRESETS.length} 組</span>
        </header>

        <div className="g2">
          {SITE_PRESETS.map((preset, idx) => (
            <button
              key={preset.id}
              type="button"
              className="ef-btn small"
              title={preset.description}
              onClick={() =>
                onApplyPreset(
                  structuredClone(preset.obstacles),
                  structuredClone(preset.waypoints),
                  preset.inputsPatch ? structuredClone(preset.inputsPatch) : undefined,
                  preset.groundWindPatch ? structuredClone(preset.groundWindPatch) : undefined
                )
              }
            >
              <span>0{idx + 1}</span>
              <span>{preset.name.split('(')[0].trim()}</span>
            </button>
          ))}
        </div>
      </section>

      {/* ==================== 02. 3D SITE OBSTACLES ==================== */}
      <section className="ef-panel">
        <header className="sec-head">
          <div className="ef-pair">
            <span className="ef-eyebrow slash">02 / OBSTACLES</span>
            <h2>工地障礙物與深坑</h2>
          </div>
          <span className="ef-field">共 {obstacles.length} 項</span>
        </header>

        <div className="stack">
          <div className="chips">
            {(
              [
                { kind: 'building', label: '+ 建築物' },
                { kind: 'wall', label: '+ 圍牆' },
                { kind: 'powerline', label: '+ 高壓電線' },
                { kind: 'excavation', label: '+ 地庫深坑' },
              ] as { kind: ObstacleKind; label: string }[]
            ).map((btn) => (
              <button
                key={btn.kind}
                type="button"
                className="ef-chip"
                onClick={() => onAddObstacle(btn.kind)}
              >
                {btn.label}
              </button>
            ))}
          </div>

          {obstacles.length > 0 ? (
            <div className="obs-scroll">
              {obstacles.map((obs, idx) => {
                const hit = sim.siteCheck.hits.find((h) => h.obstacleId === obs.id);
                const clr = hit?.effectiveClearance;
                const active = selectedObs?.id === obs.id;
                return (
                  <button
                    key={obs.id}
                    type="button"
                    className="obs-row"
                    aria-current={active ? 'true' : undefined}
                    onClick={() => onSelectObstacle(obs.id)}
                  >
                    <span>
                      <b>No.{String(idx + 1).padStart(2, '0')}</b> {obs.name}
                    </span>
                    <span className="ef-field">
                      {clr !== undefined ? `淨距 ${clr.toFixed(2)}m` : `${obs.height}m`}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="ef-empty">
              目前沒有任何工地障礙物。新增建築物、圍牆、電線或地庫深坑後，系統會在此列出即時三維淨距。
            </p>
          )}

          {selectedObs && (
            <div className="divide stack">
              <div className="sec-head" style={{ marginBottom: 0 }}>
                <label className="field" style={{ flex: 1 }}>
                  <span>選定項目名稱</span>
                  <input
                    type="text"
                    value={selectedObs.name}
                    onChange={(e) => onUpdateObstacle(selectedObs.id, { name: e.target.value })}
                  />
                </label>
                {/* Endfield strict rule: red (.danger) is ONLY for deleting! */}
                <button
                  type="button"
                  className="ef-btn small danger"
                  onClick={() => onDeleteObstacle(selectedObs.id)}
                >
                  刪除
                </button>
              </div>

              <div className="g3">
                <label className="field">
                  <span>X 座標 (m)</span>
                  <input
                    type="number"
                    step={0.5}
                    value={selectedObs.x}
                    onChange={(e) =>
                      onUpdateObstacle(selectedObs.id, { x: parseFloat(e.target.value) || 0 })
                    }
                  />
                </label>
                <label className="field">
                  <span>Z 座標 (m)</span>
                  <input
                    type="number"
                    step={0.5}
                    value={selectedObs.z}
                    onChange={(e) =>
                      onUpdateObstacle(selectedObs.id, { z: parseFloat(e.target.value) || 0 })
                    }
                  />
                </label>
                <label className="field">
                  <span>旋轉角 (°)</span>
                  <input
                    type="number"
                    step={5}
                    value={selectedObs.rotationDeg}
                    onChange={(e) =>
                      onUpdateObstacle(selectedObs.id, {
                        rotationDeg: parseFloat(e.target.value) || 0,
                      })
                    }
                  />
                </label>
              </div>

              <div className="g4">
                <label className="field">
                  <span>長 (m)</span>
                  <input
                    type="number"
                    step={0.5}
                    min={0.3}
                    value={selectedObs.length}
                    onChange={(e) =>
                      onUpdateObstacle(selectedObs.id, {
                        length: Math.max(0.3, parseFloat(e.target.value) || 1),
                      })
                    }
                  />
                </label>
                <label className="field">
                  <span>闊 (m)</span>
                  <input
                    type="number"
                    step={0.5}
                    min={0.3}
                    value={selectedObs.width}
                    onChange={(e) =>
                      onUpdateObstacle(selectedObs.id, {
                        width: Math.max(0.3, parseFloat(e.target.value) || 1),
                      })
                    }
                  />
                </label>
                <label className="field">
                  <span>{selectedObs.kind === 'excavation' ? '坑深 (m)' : '高 (m)'}</span>
                  <input
                    type="number"
                    step={0.5}
                    min={0.5}
                    value={selectedObs.height}
                    onChange={(e) =>
                      onUpdateObstacle(selectedObs.id, {
                        height: Math.max(0.5, parseFloat(e.target.value) || 2),
                      })
                    }
                  />
                </label>
                <label className="field">
                  <span>禁區 (m)</span>
                  <input
                    type="number"
                    step={0.5}
                    min={0}
                    value={selectedObs.safetyBuffer}
                    onChange={(e) =>
                      onUpdateObstacle(selectedObs.id, {
                        safetyBuffer: Math.max(0, parseFloat(e.target.value) || 0),
                      })
                    }
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ==================== 03. GROUND BEARING PRESSURE ==================== */}
      <section className="ef-panel">
        <header className="sec-head">
          <div className="ef-pair">
            <span className="ef-eyebrow slash">03 / GROUND BEARING</span>
            <h2>支腿反力與地基比壓</h2>
          </div>
          <span className="ef-field">總重 {sim.groundWind.totalSystemWeightTonnes} t</span>
        </header>

        <div className="stack">
          <label className="field">
            <span>地質承載力參考</span>
            <select
              value={
                SOIL_PRESETS.some((s) => s.kpa === groundWind.allowableBearingKpa)
                  ? groundWind.allowableBearingKpa
                  : 'custom'
              }
              onChange={(e) => {
                const v = parseInt(e.target.value, 10);
                if (!Number.isNaN(v)) onUpdateGroundWind({ allowableBearingKpa: v });
              }}
            >
              {SOIL_PRESETS.map((s) => (
                <option key={s.kpa} value={s.kpa}>
                  {s.label}
                </option>
              ))}
              <option value="custom">自訂 ({groundWind.allowableBearingKpa} kPa)</option>
            </select>
          </label>

          <div className="g3">
            <label className="field">
              <span>許容地壓 (kPa)</span>
              <input
                type="number"
                step={10}
                min={25}
                value={groundWind.allowableBearingKpa}
                onChange={(e) =>
                  onUpdateGroundWind({
                    allowableBearingKpa: Math.max(25, parseFloat(e.target.value) || 150),
                  })
                }
              />
            </label>

            {!sim.crane.isLattice ? (
              <>
                <label className="field">
                  <span>墊板長 (m)</span>
                  <input
                    type="number"
                    step={0.1}
                    min={0.6}
                    value={groundWind.matLength}
                    onChange={(e) =>
                      onUpdateGroundWind({
                        matLength: Math.max(0.6, parseFloat(e.target.value) || 1.5),
                      })
                    }
                  />
                </label>
                <label className="field">
                  <span>墊板闊 (m)</span>
                  <input
                    type="number"
                    step={0.1}
                    min={0.6}
                    value={groundWind.matWidth}
                    onChange={(e) =>
                      onUpdateGroundWind({
                        matWidth: Math.max(0.6, parseFloat(e.target.value) || 1.5),
                      })
                    }
                  />
                </label>
              </>
            ) : (
              <label className="field" style={{ gridColumn: 'span 2' }}>
                <span>單側履帶板闊度 (m)</span>
                <input
                  type="number"
                  step={0.05}
                  min={0.5}
                  value={groundWind.crawlerTrackWidth}
                  onChange={(e) =>
                    onUpdateGroundWind({
                      crawlerTrackWidth: Math.max(0.5, parseFloat(e.target.value) || 0.9),
                    })
                  }
                />
              </label>
            )}
          </div>

          <div className="g2">
            {sim.groundWind.outriggers.map((c) => (
              <div
                key={c.id}
                className={`corner ${c.utilizationPct >= 85 ? 'is-hot' : ''}`}
              >
                <span className="ef-field">
                  {c.label} │ {c.utilizationPct.toFixed(0)}%
                </span>
                <b>
                  {c.reactionTonnes.toFixed(1)} t / {c.pressureKpa.toFixed(0)} kPa
                </b>
              </div>
            ))}
          </div>

          <ul className="ef-ledger">
            <li>
              <span>建議最小方形墊板</span>
              <span className="ef-field">
                {sim.groundWind.recommendedMatSideM.toFixed(2)} m ×{' '}
                {sim.groundWind.recommendedMatSideM.toFixed(2)} m
              </span>
            </li>
          </ul>
        </div>
      </section>

      {/* ==================== 04. WIND LOAD ==================== */}
      <section className="ef-panel">
        <header className="sec-head">
          <div className="ef-pair">
            <span className="ef-eyebrow slash">04 / WIND DERATING</span>
            <h2>現場風速與迎風檢核</h2>
          </div>
          <span className="ef-field">{sim.groundWind.beaufortLabel}</span>
        </header>

        <div className="stack">
          <div className="g2">
            <label className="field">
              <span>3 秒陣風風速 (m/s)</span>
              <input
                type="number"
                step={0.5}
                min={0}
                max={25}
                value={groundWind.windSpeedMs}
                onChange={(e) =>
                  onUpdateGroundWind({
                    windSpeedMs: Math.max(0, parseFloat(e.target.value) || 0),
                  })
                }
              />
            </label>
            <label className="field">
              <span>容許風速上限</span>
              <select
                value={groundWind.maxAllowedWindMs}
                onChange={(e) =>
                  onUpdateGroundWind({ maxAllowedWindMs: parseFloat(e.target.value) })
                }
              >
                <option value={9.8}>9.8 m/s（副臂/長臂）</option>
                <option value={11.1}>11.1 m/s（5 級風）</option>
                <option value={13.8}>13.8 m/s（短主臂）</option>
              </select>
            </label>
          </div>

          <input
            type="range"
            min={0}
            max={18}
            step={0.5}
            value={groundWind.windSpeedMs}
            onChange={(e) => onUpdateGroundWind({ windSpeedMs: parseFloat(e.target.value) })}
          />

          <ul className="ef-ledger">
            <li>
              <span>迎風面積 / 側風推力</span>
              <span className="ef-field">
                {sim.groundWind.windAreaM2} m² │ {sim.groundWind.windForceKn} kN
              </span>
            </li>
            <li>
              <span>風載修正後 SWL</span>
              <span className={`ef-field ${sim.groundWind.isWindExceeded ? 'warn' : ''}`}>
                {sim.swl.toFixed(1)} t
              </span>
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
};
