import React, { useMemo, useState } from 'react';
import {
  buildLoadChartRows,
  evaluateSwl,
  getMatrixRadii,
  solveBoomGeometry,
} from '../../engine/calculator';
import { SimulationInputs, SimulationResult } from '../../types/crane';

interface LoadChartPanelProps {
  sim: SimulationResult;
  inputs: SimulationInputs;
  onUpdateInputs: (patch: Partial<SimulationInputs>) => void;
}

type TabKey = 'table' | 'matrix' | 'curve';

export const LoadChartPanel: React.FC<LoadChartPanelProps> = ({
  sim,
  inputs,
  onUpdateInputs,
}) => {
  const [activeTab, setActiveTab] = useState<TabKey>('table');

  const rows = useMemo(
    () =>
      buildLoadChartRows(
        sim.crane,
        inputs.mainBoomLength,
        sim.cw,
        sim.jib,
        sim.jibOffsetDeg,
        sim.tareWeight,
        inputs.loadWeight
      ),
    [
      sim.crane,
      inputs.mainBoomLength,
      sim.cw,
      sim.jib,
      sim.jibOffsetDeg,
      sim.tareWeight,
      inputs.loadWeight,
    ]
  );

  const matrixRadii = useMemo(
    () => getMatrixRadii(sim.crane, sim.jib, sim.jibOffsetDeg),
    [sim.crane, sim.jib, sim.jibOffsetDeg]
  );

  const validBooms = useMemo(
    () =>
      sim.crane.mainBooms.filter(
        (b) => !sim.jib.maxMainBoom || b <= sim.jib.maxMainBoom
      ),
    [sim.crane.mainBooms, sim.jib.maxMainBoom]
  );

  const curvePlot = useMemo(() => {
    const pts: { r: number; swl: number; net: number }[] = [];
    const steps = 40;
    for (let i = 0; i <= steps; i++) {
      const r = sim.minRadius + ((sim.maxRadius - sim.minRadius) * i) / steps;
      const swl = evaluateSwl(
        sim.crane,
        inputs.mainBoomLength,
        sim.cw,
        sim.jib,
        sim.jibOffsetDeg,
        r
      );
      if (swl > 0) {
        pts.push({ r, swl, net: Math.max(0, swl - sim.tareWeight) });
      }
    }
    const maxSwl = Math.max(sim.grossLoad * 1.2, ...pts.map((p) => p.swl), 10);
    return { pts, maxSwl };
  }, [
    sim.minRadius,
    sim.maxRadius,
    sim.crane,
    inputs.mainBoomLength,
    sim.cw,
    sim.jib,
    sim.jibOffsetDeg,
    sim.tareWeight,
    sim.grossLoad,
  ]);

  return (
    <section className="ef-panel stack">
      <div className="sec-head" style={{ marginBottom: 0 }}>
        <div className="ef-pair">
          <span className="ef-eyebrow slash">LOAD CHART</span>
          <h2>工作半徑吊重能力表與曲線</h2>
        </div>

        <div className="ef-seg sm" role="radiogroup" aria-label="負載表檢視模式">
          {(
            [
              { id: 'table', label: '當前配置表' },
              { id: 'matrix', label: '全臂長矩陣' },
              { id: 'curve', label: '能力曲線圖' },
            ] as { id: TabKey; label: string }[]
          ).map((t) => (
            <label key={t.id}>
              <input
                type="radio"
                name="chartTab"
                checked={activeTab === t.id}
                onChange={() => setActiveTab(t.id)}
              />
              <span>{t.label}</span>
            </label>
          ))}
        </div>
      </div>

      {/* TAB 1: CURRENT CONFIG TABLE */}
      {activeTab === 'table' && (
        <div className="ef-table-wrap tall">
          <table className="ef-table">
            <thead>
              <tr>
                <th>半徑</th>
                <th className="num">主臂仰角</th>
                <th className="num">滑輪高</th>
                <th className="num">額定 SWL</th>
                <th className="num">鈎及索具</th>
                <th className="num">可用淨重</th>
                <th>狀態 ({inputs.loadWeight.toFixed(1)}t)</th>
                <th className="num">操作</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const isCurrent = Math.abs(row.radius - sim.clampedRadius) < 0.55;
                return (
                  <tr key={row.radius} className={isCurrent ? 'is-here' : undefined}>
                    <td>
                      <b>{row.radius.toFixed(1)} m</b>
                    </td>
                    <td className="num">{row.mainAngleDeg.toFixed(1)}°</td>
                    <td className="num">{row.tipHeight.toFixed(1)} m</td>
                    <td className="num">
                      <b>{row.swl.toFixed(1)} t</b>
                    </td>
                    <td className="num">-{row.tare.toFixed(2)} t</td>
                    <td className="num">{row.net.toFixed(2)} t</td>
                    <td>
                      {row.canLift ? (
                        <span className="ef-state">可吊 +{row.margin.toFixed(1)}t</span>
                      ) : (
                        <span className="ef-state is-alert">超載 {row.margin.toFixed(1)}t</span>
                      )}
                    </td>
                    <td className="num">
                      <button
                        type="button"
                        className="ef-btn small"
                        onClick={() => onUpdateInputs({ workingRadius: row.radius })}
                      >
                        套用
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 2: FULL BOOM MATRIX */}
      {activeTab === 'matrix' && (
        <div className="ef-table-wrap tall">
          <table className="ef-table">
            <thead>
              <tr>
                <th className="stick">半徑 \ 主臂</th>
                {validBooms.map((b) => (
                  <th key={b} className="num">
                    {b === inputs.mainBoomLength ? `[${b}m]` : `${b}m`}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrixRadii.map((r) => (
                <tr key={r}>
                  <td className="stick">
                    <b>{r.toFixed(1)} m</b>
                  </td>
                  {validBooms.map((b) => {
                    const g = solveBoomGeometry(
                      sim.crane,
                      b,
                      sim.jib.length,
                      sim.jibOffsetDeg
                    );
                    if (r < g.minRadius - 0.5 || r > g.maxRadius + 0.5) {
                      return (
                        <td key={b} className="num ef-field">
                          --
                        </td>
                      );
                    }
                    const swl = evaluateSwl(
                      sim.crane,
                      b,
                      sim.cw,
                      sim.jib,
                      sim.jibOffsetDeg,
                      r
                    );
                    if (swl <= 0) {
                      return (
                        <td key={b} className="num ef-field">
                          --
                        </td>
                      );
                    }
                    const canLift = swl - sim.tareWeight >= inputs.loadWeight;
                    const isSelected =
                      b === inputs.mainBoomLength && Math.abs(r - sim.clampedRadius) < 0.6;
                    return (
                      <td
                        key={b}
                        onClick={() =>
                          onUpdateInputs({ mainBoomLength: b, workingRadius: r })
                        }
                        className={`num pick ${isSelected ? 'sel' : !canLift ? 'over' : ''}`}
                        title={`套用：主臂 ${b}m / 半徑 ${r}m (SWL ${swl}t)`}
                      >
                        {swl.toFixed(1)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 3: MONOCHROME + SIGNAL CAPACITY CURVE */}
      {activeTab === 'curve' && (
        <div className="stack">
          <div className="note-row ef-field">
            <span>實線：額定 SWL 曲線 │ 虛線：當前總吊重 {sim.grossLoad.toFixed(2)} t │ 方塊：當前工作點</span>
            <span>點擊圖面任意位置可切換半徑</span>
          </div>

          {curvePlot.pts.length > 1 ? (
            <svg
              viewBox="0 0 800 220"
              style={{ width: '100%', height: '14rem', cursor: 'crosshair', display: 'block' }}
              aria-label="額定吊重與工作半徑曲線圖"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const relX = (e.clientX - rect.left) / rect.width;
                const svgX = relX * 800;
                const padL = 55;
                const padR = 25;
                const plotW = 800 - padL - padR;
                const t = Math.max(0, Math.min(1, (svgX - padL) / plotW));
                const newR =
                  Math.round((sim.minRadius + t * (sim.maxRadius - sim.minRadius)) * 2) / 2;
                onUpdateInputs({ workingRadius: newR });
              }}
            >
              {(() => {
                const padL = 55;
                const padR = 25;
                const padT = 16;
                const padB = 32;
                const plotW = 800 - padL - padR;
                const plotH = 220 - padT - padB;
                const minR = sim.minRadius;
                const maxR = Math.max(minR + 1, sim.maxRadius);
                const maxY = curvePlot.maxSwl;

                const toX = (r: number) => padL + ((r - minR) / (maxR - minR)) * plotW;
                const toY = (v: number) => padT + plotH - (Math.min(maxY, v) / maxY) * plotH;

                const swlPath = curvePlot.pts
                  .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(p.r).toFixed(1)} ${toY(p.swl).toFixed(1)}`)
                  .join(' ');

                const areaPath = `${swlPath} L ${toX(curvePlot.pts[curvePlot.pts.length - 1].r).toFixed(1)} ${
                  padT + plotH
                } L ${toX(curvePlot.pts[0].r).toFixed(1)} ${padT + plotH} Z`;

                const grossY = toY(sim.grossLoad);
                const curX = toX(sim.clampedRadius);
                const curSwlY = toY(sim.swl);

                return (
                  <>
                    {[0, 0.25, 0.5, 0.75, 1].map((f) => {
                      const val = maxY * f;
                      const y = toY(val);
                      return (
                        <g key={f}>
                          <line
                            x1={padL}
                            y1={y}
                            x2={800 - padR}
                            y2={y}
                            stroke="var(--ef-rule)"
                            strokeWidth="1"
                          />
                          <text
                            x={padL - 8}
                            y={y + 3}
                            textAnchor="end"
                            fill="var(--ef-ink-2)"
                            fontSize="10"
                            fontFamily="var(--ef-font-ui)"
                          >
                            {val.toFixed(0)}t
                          </text>
                        </g>
                      );
                    })}

                    {[0, 0.2, 0.4, 0.6, 0.8, 1].map((f) => {
                      const rVal = minR + (maxR - minR) * f;
                      const x = toX(rVal);
                      return (
                        <g key={f}>
                          <line
                            x1={x}
                            y1={padT}
                            x2={x}
                            y2={padT + plotH}
                            stroke="var(--ef-rule)"
                            strokeWidth="1"
                          />
                          <text
                            x={x}
                            y={padT + plotH + 18}
                            textAnchor="middle"
                            fill="var(--ef-ink-2)"
                            fontSize="10"
                            fontFamily="var(--ef-font-ui)"
                          >
                            {rVal.toFixed(1)}m
                          </text>
                        </g>
                      );
                    })}

                    <path d={areaPath} fill="var(--ef-chip)" fillOpacity="0.55" />
                    <path d={swlPath} fill="none" stroke="var(--ef-ink)" strokeWidth="2.2" />

                    <line
                      x1={padL}
                      y1={grossY}
                      x2={800 - padR}
                      y2={grossY}
                      stroke="var(--ef-trace)"
                      strokeWidth="1.5"
                      strokeDasharray="6 4"
                    />

                    <line
                      x1={curX}
                      y1={padT}
                      x2={curX}
                      y2={padT + plotH}
                      stroke="var(--ef-ink-2)"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                    />

                    {/* Square markers per Endfield chart rule (no round red/green dots) */}
                    <rect
                      x={curX - 4.5}
                      y={curSwlY - 4.5}
                      width="9"
                      height="9"
                      fill="var(--ef-ink)"
                    />
                    <rect
                      x={curX - 5.5}
                      y={grossY - 5.5}
                      width="11"
                      height="11"
                      fill="var(--ef-signal)"
                      stroke="var(--ef-ink)"
                      strokeWidth="1.5"
                    />
                  </>
                );
              })()}
            </svg>
          ) : (
            <p className="ef-empty">此主臂與副臂組合無有效負載曲線數據。</p>
          )}
        </div>
      )}
    </section>
  );
};
