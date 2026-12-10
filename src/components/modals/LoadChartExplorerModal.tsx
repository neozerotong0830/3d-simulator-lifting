import React, { useEffect, useMemo, useRef, useState } from 'react';
import { evaluateSwl, getMatrixRadii, solveBoomGeometry } from '../../engine/calculator';
import { CraneDatabase, SimulationInputs, SimulationResult } from '../../types/crane';

interface LoadChartExplorerModalProps {
  isOpen: boolean;
  onClose: () => void;
  db: CraneDatabase;
  sim: SimulationResult;
  inputs: SimulationInputs;
  onApplySelection: (patch: Partial<SimulationInputs>, craneId: string) => void;
}

export const LoadChartExplorerModal: React.FC<LoadChartExplorerModalProps> = ({
  isOpen,
  onClose,
  db,
  sim,
  inputs,
  onApplySelection,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [craneId, setCraneId] = useState(sim.crane.id);
  const [cwIdx, setCwIdx] = useState(inputs.cwIndex);
  const [jibIdx, setJibIdx] = useState(inputs.jibIndex);
  const [jibOffset, setJibOffset] = useState(sim.jibOffsetDeg);
  const [displayMode, setDisplayMode] = useState<'gross' | 'net'>('gross');

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (isOpen && !dlg.open) {
      setCraneId(sim.crane.id);
      setCwIdx(inputs.cwIndex);
      setJibIdx(inputs.jibIndex);
      setJibOffset(sim.jibOffsetDeg);
      dlg.showModal();
    } else if (!isOpen && dlg.open) {
      dlg.close();
    }
  }, [isOpen, sim.crane.id, inputs.cwIndex, inputs.jibIndex, sim.jibOffsetDeg]);

  const crane = db[craneId] ?? sim.crane;
  const brands = useMemo(
    () => Array.from(new Set(Object.values(db).map((c) => c.brand))).sort(),
    [db]
  );
  const modelsOfBrand = useMemo(
    () => Object.values(db).filter((c) => c.brand === crane.brand),
    [db, crane.brand]
  );

  const cw =
    crane.counterweights[Math.min(cwIdx, crane.counterweights.length - 1)] ??
    crane.counterweights[0];
  const jib = crane.jibs[Math.min(jibIdx, crane.jibs.length - 1)] ?? crane.jibs[0];
  const activeOffset = jib.offsets.includes(jibOffset) ? jibOffset : jib.offsets[0] ?? 0;

  const validBooms = useMemo(
    () => crane.mainBooms.filter((b) => !jib.maxMainBoom || b <= jib.maxMainBoom),
    [crane.mainBooms, jib.maxMainBoom]
  );

  const radii = useMemo(
    () => getMatrixRadii(crane, jib, activeOffset),
    [crane, jib, activeOffset]
  );

  return (
    <dialog
      ref={dialogRef}
      className="modal"
      aria-labelledby="matrix-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      {isOpen && (
        <div className="sheet">
          <header>
            <div className="ef-pair">
              <span className="ef-eyebrow slash">LOAD MATRIX</span>
              <h2 id="matrix-title" style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800 }}>
                各型號吊機完整負載總表查詢
              </h2>
            </div>
            <button type="button" className="ef-btn small" onClick={onClose}>
              關閉視窗
            </button>
          </header>

          <div className="body stack">
            {/* Filters */}
            <div className="g4 ef-form">
              <label className="field">
                <span>01 / 品牌</span>
                <select
                  value={crane.brand}
                  onChange={(e) => {
                    const first = Object.values(db).find((c) => c.brand === e.target.value);
                    if (first) {
                      setCraneId(first.id);
                      setCwIdx(0);
                      setJibIdx(0);
                      setJibOffset(first.jibs[0]?.offsets[0] ?? 0);
                    }
                  }}
                >
                  {brands.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>02 / 型號</span>
                <select
                  value={crane.id}
                  onChange={(e) => {
                    const next = db[e.target.value];
                    if (next) {
                      setCraneId(next.id);
                      setCwIdx(0);
                      setJibIdx(0);
                      setJibOffset(next.jibs[0]?.offsets[0] ?? 0);
                    }
                  }}
                >
                  {modelsOfBrand.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>03 / 配重</span>
                <select
                  value={cwIdx}
                  onChange={(e) => setCwIdx(parseInt(e.target.value, 10))}
                >
                  {crane.counterweights.map((c, idx) => (
                    <option key={idx} value={idx}>
                      {c.weight} t
                    </option>
                  ))}
                </select>
              </label>

              <div className="g2">
                <label className="field">
                  <span>04 / 副臂</span>
                  <select
                    value={jibIdx}
                    onChange={(e) => {
                      const idx = parseInt(e.target.value, 10);
                      setJibIdx(idx);
                      setJibOffset(crane.jibs[idx]?.offsets[0] ?? 0);
                    }}
                  >
                    {crane.jibs.map((j, idx) => (
                      <option key={idx} value={idx}>
                        {j.length === 0 ? '無副臂' : `${j.length}m`}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>傾角</span>
                  <select
                    value={activeOffset}
                    disabled={jib.length === 0}
                    onChange={(e) => setJibOffset(parseFloat(e.target.value))}
                  >
                    {jib.offsets.map((o) => (
                      <option key={o} value={o}>
                        {o}°
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            <div className="note-row">
              <span className="ef-field">
                最大吊重 {crane.maxCap}t │ 主臂寬 {crane.boomWidth}m │ 副臂寬 {crane.jibWidth}m │
                仰角 {crane.minAngle}°–{crane.maxAngle}°
              </span>
              <div className="ef-seg sm" role="radiogroup" aria-label="數值顯示模式">
                <label>
                  <input
                    type="radio"
                    name="dispMode"
                    checked={displayMode === 'gross'}
                    onChange={() => setDisplayMode('gross')}
                  />
                  <span>額定總吊重 SWL</span>
                </label>
                <label>
                  <input
                    type="radio"
                    name="dispMode"
                    checked={displayMode === 'net'}
                    onChange={() => setDisplayMode('net')}
                  />
                  <span>扣除鈎索後淨重</span>
                </label>
              </div>
            </div>

            {/* Matrix Table */}
            <div className="ef-table-wrap" style={{ maxHeight: '52vh', overflow: 'auto' }}>
              <table className="ef-table">
                <thead>
                  <tr>
                    <th className="stick">半徑 \ 主臂</th>
                    {validBooms.map((b) => (
                      <th key={b} className="num">
                        MAIN {b}m{jib.length > 0 ? ` +${jib.length}m` : ''}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {radii.map((r) => (
                    <tr key={r}>
                      <td className="stick">
                        <b>{r.toFixed(1)} m</b>
                      </td>
                      {validBooms.map((b) => {
                        const g = solveBoomGeometry(crane, b, jib.length, activeOffset, r);
                        if (r < g.minRadius - 0.5 || r > g.maxRadius + 0.5) {
                          return (
                            <td key={b} className="num ef-field">
                              --
                            </td>
                          );
                        }
                        const swl = evaluateSwl(crane, b, cw, jib, activeOffset, r);
                        if (swl <= 0) {
                          return (
                            <td key={b} className="num ef-field">
                              --
                            </td>
                          );
                        }
                        const net = Math.max(0, swl - sim.tareWeight);
                        const val = displayMode === 'gross' ? swl : net;
                        const canLift = net >= inputs.loadWeight;
                        const isActive =
                          crane.id === sim.crane.id &&
                          b === inputs.mainBoomLength &&
                          Math.abs(r - sim.clampedRadius) < 0.6;

                        return (
                          <td
                            key={b}
                            onClick={() => {
                              onApplySelection(
                                {
                                  mainBoomLength: b,
                                  cwIndex: cwIdx,
                                  jibIndex: jibIdx,
                                  jibOffset: activeOffset,
                                  workingRadius: r,
                                },
                                crane.id
                              );
                              onClose();
                            }}
                            className={`num pick ${isActive ? 'sel' : !canLift ? 'over' : ''}`}
                          >
                            <div>
                              <b>{val.toFixed(1)} t</b>
                            </div>
                            <div className="ef-field" style={{ fontSize: '0.66rem' }}>
                              {g.mainBoomAngleDeg.toFixed(0)}° / H{g.sheaveHeight.toFixed(0)}m
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <footer>
            <span className="ef-field">
              白底：可吊起當前貨物 ({inputs.loadWeight.toFixed(1)}t) │ 斜線紋：低於貨物需求 │
              琥珀底：當前選中工作點
            </span>
            <span className="ef-field">點擊任意格仔直接套用該配置</span>
          </footer>
        </div>
      )}
    </dialog>
  );
};
