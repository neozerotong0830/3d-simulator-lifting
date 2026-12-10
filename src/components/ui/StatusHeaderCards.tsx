import React from 'react';
import { GroundWindInputs, SimulationResult } from '../../types/crane';

interface StatusHeaderCardsProps {
  sim: SimulationResult;
  loadWeight: number;
  riggingWeight: number;
  groundWindInputs: GroundWindInputs;
}

export const StatusHeaderCards: React.FC<StatusHeaderCardsProps> = ({
  sim,
  loadWeight,
  riggingWeight,
  groundWindInputs,
}) => {
  const siteClr = sim.siteCheck.minSiteClearance;
  const overallClr = siteClr !== null ? Math.min(sim.minClearance, siteClr) : sim.minClearance;
  const clrAlert = sim.isCollision || sim.siteCheck.isSiteCollision || overallClr < 1.0;
  const lmiAlert = sim.isCraneOverload || sim.utilizationPct >= 85;
  const groundAlert =
    sim.groundWind.isGroundOverload ||
    sim.groundWind.isWindExceeded ||
    sim.groundWind.isGroundCaution ||
    sim.groundWind.isWindCaution;

  const levelAttr =
    sim.verdictLevel === 'DANGER'
      ? 'danger'
      : sim.verdictLevel === 'CAUTION'
        ? 'caution'
        : 'safe';

  const utilPadded =
    sim.swl > 0
      ? `${String(Math.min(999, Math.round(sim.utilizationPct))).padStart(3, '0')}%`
      : '---';

  return (
    <div className="stack">
      {/* Verdict Bar: Ink when safe, Signal fill when caution, Hatched Signal + Heavy Border when danger */}
      <div className="verdict" data-level={levelAttr} role="status">
        <div className="code">
          <small>// STATUS</small>
          <b>{sim.verdictCode}</b>
        </div>
        <div className="text">
          <strong>{sim.verdictSubTag}</strong>
          <p>{sim.verdictDetail}</p>
        </div>
      </div>

      {/* 4 Telemetry Plates */}
      <div className="kpis">
        {/* 01 Gross vs SWL */}
        <section className="ef-panel kpi">
          <div className="lab">
            <span className="ef-eyebrow slash">01 / GROSS LOAD</span>
            <span className={`ef-state ${sim.isCraneOverload ? 'is-alert' : ''}`}>
              {sim.isCraneOverload ? '超載' : '額定內'}
            </span>
          </div>
          <div className={`big ${sim.isCraneOverload ? 'hot' : ''}`}>
            <span>{sim.grossLoad.toFixed(2)}</span>
            <small>/ {sim.swl > 0 ? `${sim.swl.toFixed(1)} t` : 'N/A'}</small>
          </div>
          <div className="sub ef-field">
            <span>
              貨 {loadWeight.toFixed(1)} │ 鈎 {sim.hook.weight.toFixed(2)} │ 索{' '}
              {riggingWeight.toFixed(2)} t
            </span>
          </div>
        </section>

        {/* 02 LMI Utilization with 24-cell mechanical progress bar */}
        <section className="ef-panel kpi">
          <div className="lab">
            <span className="ef-eyebrow slash">02 / UTILIZATION</span>
            <span className={`ef-state ${lmiAlert ? 'is-alert' : ''}`}>
              餘裕 {sim.netMargin >= 0 ? `+${sim.netMargin.toFixed(1)}t` : `${sim.netMargin.toFixed(1)}t`}
            </span>
          </div>
          <div className={`big ${lmiAlert ? 'hot' : ''}`}>
            <span>{sim.swl > 0 ? `${sim.utilizationPct.toFixed(1)}%` : '---'}</span>
            <small>LMI</small>
          </div>
          <div
            className="ef-progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(Math.min(100, sim.utilizationPct))}
            style={{ '--p': Math.min(1, Math.max(0, sim.utilizationPct / 100)) } as React.CSSProperties}
          >
            <span className="ef-eyebrow">LOAD RATIO</span>
            <span className="ef-field">{utilPadded}</span>
            <i />
          </div>
        </section>

        {/* 03 3D Spatial Clearance */}
        <section className="ef-panel kpi">
          <div className="lab">
            <span className="ef-eyebrow slash">03 / CLEARANCE</span>
            <span className={`ef-state ${clrAlert ? 'is-alert' : ''}`}>
              {sim.isCollision || sim.siteCheck.isSiteCollision
                ? '干涉'
                : clrAlert
                  ? '臨界 <1m'
                  : '淨空合格'}
            </span>
          </div>
          <div className={`big ${clrAlert ? 'hot' : ''}`}>
            <span>{overallClr.toFixed(2)}</span>
            <small>m</small>
          </div>
          <div className="sub ef-field">
            <span>主臂 {sim.mainBoomClearance.distance.toFixed(2)}m</span>
            <span>工地 {siteClr !== null ? `${siteClr.toFixed(2)}m` : '無障礙'}</span>
          </div>
        </section>

        {/* 04 Ground Bearing & Wind */}
        <section className="ef-panel kpi">
          <div className="lab">
            <span className="ef-eyebrow slash">04 / GROUND & WIND</span>
            <span className={`ef-state ${groundAlert ? 'is-alert' : ''}`}>
              {sim.groundWind.isGroundOverload
                ? '地壓超限'
                : sim.groundWind.isWindExceeded
                  ? '風速超限'
                  : '地基正常'}
            </span>
          </div>
          <div className={`big ${groundAlert ? 'hot' : ''}`}>
            <span>{sim.groundWind.maxBearingKpa.toFixed(0)}</span>
            <small>/ {groundWindInputs.allowableBearingKpa} kPa</small>
          </div>
          <div className="sub ef-field">
            <span>反力 {sim.groundWind.maxCornerTonnes.toFixed(1)}t</span>
            <span>
              風 {groundWindInputs.windSpeedMs} m/s ({sim.groundWind.windForceKn} kN)
            </span>
          </div>
        </section>
      </div>
    </div>
  );
};
