import React, { useMemo } from 'react';
import { BeamType, CraneDatabase, SimulationInputs, SimulationResult } from '../../types/crane';

interface SidebarControlsProps {
  db: CraneDatabase;
  inputs: SimulationInputs;
  sim: SimulationResult;
  onUpdate: (patch: Partial<SimulationInputs>) => void;
  onSelectCrane: (craneId: string) => void;
}

export const SidebarControls: React.FC<SidebarControlsProps> = ({
  db,
  inputs,
  sim,
  onUpdate,
  onSelectCrane,
}) => {
  const allCranes = useMemo(() => Object.values(db), [db]);
  const brands = useMemo(
    () => Array.from(new Set(allCranes.map((c) => c.brand))).sort(),
    [allCranes]
  );

  const currentBrand = sim.crane.brand;
  const cranesOfBrand = useMemo(
    () => allCranes.filter((c) => c.brand === currentBrand),
    [allCranes, currentBrand]
  );

  const handleBrandChange = (brand: string) => {
    const first = allCranes.find((c) => c.brand === brand);
    if (first) onSelectCrane(first.id);
  };

  return (
    <div className="stack ef-form">
      {/* ==================== 01. CRANE SETUP ==================== */}
      <section className="ef-panel">
        <header className="sec-head">
          <div className="ef-pair">
            <span className="ef-eyebrow slash">01 / CRANE SETUP</span>
            <h2>吊機型號與配置</h2>
          </div>
          <span className="ef-state">{sim.crane.isLattice ? '桁架履帶' : '全地面伸縮'}</span>
        </header>

        <div className="stack">
          <div className="g2">
            <label className="field">
              <span>品牌</span>
              <select
                value={currentBrand}
                onChange={(e) => handleBrandChange(e.target.value)}
              >
                {brands.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>型號</span>
              <select
                value={sim.crane.id}
                onChange={(e) => onSelectCrane(e.target.value)}
              >
                {cranesOfBrand.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name.replace(`${c.brand} `, '')}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="g2">
            <label className="field">
              <span>主臂長度</span>
              <select
                value={inputs.mainBoomLength}
                onChange={(e) => {
                  const newBoom = parseFloat(e.target.value);
                  const activeJib = sim.crane.jibs[inputs.jibIndex];
                  const resetJib =
                    activeJib?.maxMainBoom && newBoom > activeJib.maxMainBoom ? 0 : inputs.jibIndex;
                  onUpdate({ mainBoomLength: newBoom, jibIndex: resetJib });
                }}
              >
                {!sim.crane.isLattice &&
                  !sim.crane.mainBooms.some(
                    (b) => Math.abs(b - inputs.mainBoomLength) < 0.05
                  ) && (
                    <option value={inputs.mainBoomLength}>
                      {inputs.mainBoomLength.toFixed(1)} m (無段伸縮)
                    </option>
                  )}
                {sim.crane.mainBooms.map((len) => (
                  <option key={len} value={len}>
                    {len.toFixed(1)} m
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>車尾配重</span>
              <select
                value={inputs.cwIndex}
                onChange={(e) => onUpdate({ cwIndex: parseInt(e.target.value, 10) })}
              >
                {sim.crane.counterweights.map((c, idx) => (
                  <option key={idx} value={idx}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="g2">
            <label className="field">
              <span>副臂配置</span>
              <select
                value={sim.jib.length === 0 ? 0 : inputs.jibIndex}
                onChange={(e) => {
                  const idx = parseInt(e.target.value, 10);
                  const chosen = sim.crane.jibs[idx] ?? sim.crane.jibs[0];
                  onUpdate({
                    jibIndex: idx,
                    jibOffset: chosen.offsets[0] ?? 0,
                  });
                }}
              >
                {sim.crane.jibs.map((j, idx) => {
                  const disabled = Boolean(j.maxMainBoom && inputs.mainBoomLength > j.maxMainBoom);
                  return (
                    <option key={idx} value={idx} disabled={disabled}>
                      {j.name}
                      {disabled ? ` (限主臂≤${j.maxMainBoom}m)` : ''}
                    </option>
                  );
                })}
              </select>
            </label>

            <label className="field">
              <span>副臂安裝傾角</span>
              <select
                value={sim.jibOffsetDeg}
                disabled={sim.jib.length === 0}
                onChange={(e) => onUpdate({ jibOffset: parseFloat(e.target.value) })}
              >
                {sim.jib.offsets.map((off) => (
                  <option key={off} value={off}>
                    {off}°
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="field">
            <span>吊鈎組規格與自重</span>
            <select
              value={sim.hook.id}
              onChange={(e) => onUpdate({ hookId: e.target.value })}
            >
              {sim.crane.hooks.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} [上限 {h.capacity}t]
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {/* ==================== 02. 3D RADIUS, SLEW & HOIST ==================== */}
      <section className="ef-panel">
        <header className="sec-head">
          <div className="ef-pair">
            <span className="ef-eyebrow slash">02 / KINEMATICS</span>
            <h2>工作半徑、迴轉與吊高</h2>
          </div>
          <span className="ef-field">尾迴轉 {sim.crane.tailSwing} m</span>
        </header>

        <div className="stack">
          {/* Working Radius */}
          <div className="rng">
            <div className="rng-top">
              <span>工作半徑 (Working Radius)</span>
              <span className="rng-val">
                <input
                  type="number"
                  step={0.5}
                  min={sim.minRadius}
                  max={sim.maxRadius}
                  value={sim.clampedRadius}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (!Number.isNaN(val)) onUpdate({ workingRadius: val });
                  }}
                />
                <i>m</i>
              </span>
            </div>
            <input
              type="range"
              min={sim.minRadius}
              max={sim.maxRadius}
              step={0.5}
              value={sim.clampedRadius}
              onChange={(e) => onUpdate({ workingRadius: parseFloat(e.target.value) })}
            />
            <div className="rng-foot">
              <span>最小 {sim.minRadius.toFixed(1)}m</span>
              <span>
                主臂 {sim.mainBoomAngleDeg.toFixed(1)}°
                {sim.jib.length > 0 ? ` / 副臂 ${sim.jibAngleDeg.toFixed(1)}°` : ''}
              </span>
              <span>最大 {sim.maxRadius.toFixed(1)}m</span>
            </div>
          </div>

          {/* Slew Angle */}
          <div className="rng divide">
            <div className="rng-top">
              <span>3D 迴轉方位角 (Slew)</span>
              <span className="rng-val">
                <input
                  type="number"
                  step={1}
                  min={-180}
                  max={180}
                  value={inputs.slewAngle}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (!Number.isNaN(val)) {
                      onUpdate({ slewAngle: Math.max(-180, Math.min(180, val)) });
                    }
                  }}
                />
                <i>°</i>
              </span>
            </div>
            <input
              type="range"
              min={-180}
              max={180}
              step={1}
              value={inputs.slewAngle}
              onChange={(e) => onUpdate({ slewAngle: parseFloat(e.target.value) })}
            />
            <div className="chips">
              {[-90, -45, 0, 45, 90, 180].map((deg) => (
                <button
                  key={deg}
                  type="button"
                  className="ef-chip"
                  aria-pressed={inputs.slewAngle === deg}
                  onClick={() => onUpdate({ slewAngle: deg })}
                >
                  {deg}°
                </button>
              ))}
            </div>
          </div>

          {/* Load Elevation */}
          <div className="rng divide">
            <div className="rng-top">
              <span>貨物底部高度 (支援深坑負值)</span>
              <span className="rng-val">
                <input
                  type="number"
                  step={0.5}
                  min={-25}
                  max={90}
                  value={inputs.loadElevation}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (!Number.isNaN(val)) onUpdate({ loadElevation: Math.max(-25, val) });
                  }}
                />
                <i>m</i>
              </span>
            </div>
            <input
              type="range"
              min={-15}
              max={Math.max(5, Math.ceil(sim.sheaveHeight))}
              step={0.5}
              value={inputs.loadElevation}
              onChange={(e) => onUpdate({ loadElevation: parseFloat(e.target.value) })}
            />
            <div className="rng-foot">
              <span>深坑 -15m / 地面 0m</span>
              <span className={sim.isTwoBlock ? 'hot' : ''}>
                吊鈎 {sim.hookElevation.toFixed(1)}m
              </span>
              <span>滑輪 {sim.sheaveHeight.toFixed(1)}m</span>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== 03. LOAD & 3D RIGGING ==================== */}
      <section className="ef-panel">
        <header className="sec-head">
          <div className="ef-pair">
            <span className="ef-eyebrow slash">03 / LOAD & RIGGING</span>
            <h2>吊運物件與吊索設定</h2>
          </div>
          <span className="ef-field">EN 13414 / HK CoP</span>
        </header>

        <div className="stack">
          <div className="g3">
            <label className="field">
              <span>長 L (m)</span>
              <input
                type="number"
                step={0.1}
                min={0.5}
                max={40}
                value={inputs.loadLength}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (!Number.isNaN(v) && v > 0) onUpdate({ loadLength: v });
                }}
              />
            </label>
            <label className="field">
              <span>闊 W (m)</span>
              <input
                type="number"
                step={0.1}
                min={0.5}
                max={40}
                value={inputs.loadWidth}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (!Number.isNaN(v) && v > 0) onUpdate({ loadWidth: v });
                }}
              />
            </label>
            <label className="field">
              <span>高 H (m)</span>
              <input
                type="number"
                step={0.1}
                min={0.3}
                max={30}
                value={inputs.loadHeight}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (!Number.isNaN(v) && v > 0) onUpdate({ loadHeight: v });
                }}
              />
            </label>
          </div>

          <div className="g2">
            <label className="field">
              <span>貨物淨重 (t)</span>
              <input
                type="number"
                step={0.1}
                min={0.1}
                max={300}
                value={inputs.loadWeight}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (!Number.isNaN(v) && v >= 0) onUpdate({ loadWeight: v });
                }}
              />
            </label>

            <div className="field">
              <span>
                <span>貨物水平轉角</span>
                <b className="ef-field">{inputs.loadYaw}°</b>
              </span>
              <div className="chips">
                {[
                  { label: '-45° 斜向', val: -45 },
                  { label: '0° 長向', val: 0 },
                  { label: '45° 斜向', val: 45 },
                  { label: '90° 闊向', val: 90 },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    className="ef-chip"
                    aria-pressed={inputs.loadYaw === opt.val}
                    onClick={() => onUpdate({ loadYaw: opt.val })}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="divide stack">
            <div className="ef-seg sm" role="radiogroup" aria-label="吊索輸入模式">
              <label>
                <input
                  type="radio"
                  name="slingMode"
                  checked={inputs.slingMode === 'length'}
                  onChange={() => onUpdate({ slingMode: 'length' })}
                />
                <span>依吊索長度</span>
              </label>
              <label>
                <input
                  type="radio"
                  name="slingMode"
                  checked={inputs.slingMode === 'angle'}
                  onChange={() => onUpdate({ slingMode: 'angle' })}
                />
                <span>依對角夾角</span>
              </label>
            </div>

            <div className="g2">
              <label className="field">
                <span>吊索腿數</span>
                <select
                  value={inputs.slingLegs}
                  onChange={(e) =>
                    onUpdate({ slingLegs: parseInt(e.target.value, 10) as 1 | 2 | 3 | 4 })
                  }
                >
                  <option value={1}>1 腿（單點直吊）</option>
                  <option value={2}>2 腿（對稱雙索）</option>
                  <option value={3}>3 腿（三點分載）</option>
                  <option value={4}>4 腿（按 2 腿計載）</option>
                </select>
              </label>

              <label className="field">
                <span>吊樑種類</span>
                <select
                  value={inputs.beamType}
                  onChange={(e) => onUpdate({ beamType: e.target.value as BeamType })}
                >
                  <option value="none">無吊樑 (Direct)</option>
                  <option value="spreader">撐桿吊樑 (Spreader)</option>
                  <option value="lifting_beam">中吊橫樑 (Lifting Beam)</option>
                </select>
              </label>
            </div>

            <div className="g3">
              <label className="field">
                <span>索長 (m)</span>
                <input
                  type="number"
                  step={0.1}
                  min={0.5}
                  max={35}
                  disabled={
                    inputs.slingMode === 'angle' &&
                    inputs.beamType !== 'lifting_beam' &&
                    inputs.slingLegs > 1
                  }
                  value={
                    inputs.slingMode === 'angle' &&
                    inputs.beamType !== 'lifting_beam' &&
                    inputs.slingLegs > 1
                      ? Number(sim.computedSlingLength.toFixed(2))
                      : inputs.slingLength
                  }
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (!Number.isNaN(v) && v > 0) onUpdate({ slingLength: v });
                  }}
                />
              </label>

              <label className="field">
                <span>對角 (°)</span>
                <input
                  type="number"
                  step={1}
                  min={10}
                  max={150}
                  disabled={
                    inputs.slingMode === 'length' ||
                    inputs.beamType === 'lifting_beam' ||
                    inputs.slingLegs === 1
                  }
                  value={
                    inputs.slingMode === 'length' ||
                    inputs.beamType === 'lifting_beam' ||
                    inputs.slingLegs === 1
                      ? Math.round(sim.computedApexAngleDeg)
                      : inputs.slingAngle
                  }
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (!Number.isNaN(v)) onUpdate({ slingAngle: v });
                  }}
                />
              </label>

              <label className="field">
                <span>內縮 (m)</span>
                <input
                  type="number"
                  step={0.1}
                  min={0}
                  max={10}
                  value={inputs.lugInset}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (!Number.isNaN(v) && v >= 0) onUpdate({ lugInset: v });
                  }}
                />
              </label>
            </div>

            <div className="g2">
              <label className="field">
                <span>索具/吊樑總重 (t)</span>
                <input
                  type="number"
                  step={0.05}
                  min={0}
                  max={30}
                  value={inputs.riggingWeight}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (!Number.isNaN(v) && v >= 0) onUpdate({ riggingWeight: v });
                  }}
                />
              </label>

              <label className="field">
                <span>單腿 WLL 上限 (t)</span>
                <input
                  type="number"
                  step={0.1}
                  min={0}
                  placeholder="留空不檢"
                  value={inputs.singleLegWll ?? ''}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    if (!raw) onUpdate({ singleLegWll: null });
                    else {
                      const v = parseFloat(raw);
                      if (!Number.isNaN(v)) onUpdate({ singleLegWll: v });
                    }
                  }}
                />
              </label>
            </div>

            <ul className="ef-ledger">
              <li>
                <span>索具垂直佔高</span>
                <span className="ef-field">{sim.riggingVerticalHeight.toFixed(2)} m</span>
              </li>
              <li>
                <span>對角夾角 / 單腿拉力</span>
                <span
                  className={`ef-field ${
                    sim.isSlingAngleCaution || sim.isSlingAngleViolation || sim.isSlingOverload
                      ? 'warn'
                      : ''
                  }`}
                >
                  {sim.computedApexAngleDeg.toFixed(1)}° │ {sim.singleLegTension.toFixed(2)} t (EN ×
                  {sim.enModeFactor.toFixed(1)})
                </span>
              </li>
            </ul>

            {(sim.isSlingAngleViolation || sim.isSlingAngleCaution) && (
              <p
                className="ef-notice"
                data-flag={sim.isSlingAngleViolation ? '禁用' : '注意'}
              >
                {sim.isSlingAngleViolation
                  ? `對角夾角 ${sim.computedApexAngleDeg.toFixed(1)}° 超出 EN 13414 上限 120°，請加長吊索或改用吊樑。`
                  : `對角夾角 ${sim.computedApexAngleDeg.toFixed(1)}° 大於香港作業守則建議 60°。`}
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
