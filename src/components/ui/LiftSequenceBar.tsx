import React, { useEffect, useRef, useState } from 'react';
import { interpolateLiftSequence } from '../../engine/siteAndGroundEngine';
import { LiftWaypoint, PathAuditSummary, SimulationInputs } from '../../types/crane';

interface LiftSequenceBarProps {
  waypoints: LiftWaypoint[];
  pathAudit: PathAuditSummary;
  inputs: SimulationInputs;
  isTelescopic: boolean;
  onScrubPose: (patch: Partial<SimulationInputs>) => void;
  onCaptureCurrentToWaypoint: (wpId: 'pick' | 'via' | 'set') => void;
}

export const LiftSequenceBar: React.FC<LiftSequenceBarProps> = ({
  waypoints,
  pathAudit,
  inputs,
  isTelescopic,
  onScrubPose,
  onCaptureCurrentToWaypoint,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const progressRef = useRef(0);

  const buildPatch = (pose: ReturnType<typeof interpolateLiftSequence>): Partial<SimulationInputs> => ({
    workingRadius: pose.radius,
    slewAngle: pose.slewAngle,
    loadElevation: pose.elevation,
    loadYaw: pose.loadYaw,
    ...(isTelescopic && pose.boomLength !== undefined ? { mainBoomLength: pose.boomLength } : {}),
  });

  const applyProgress = (p: number) => {
    const clamped = Math.max(0, Math.min(1, p));
    progressRef.current = clamped;
    setProgress(clamped);
    const pose = interpolateLiftSequence(waypoints, clamped, inputs.mainBoomLength);
    onScrubPose(buildPatch(pose));
  };

  useEffect(() => {
    if (!isPlaying) return;
    let lastTime = performance.now();
    let animId = 0;

    const tick = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;
      const next = progressRef.current + dt * 0.14;
      if (next >= 1) {
        progressRef.current = 1;
        setProgress(1);
        setIsPlaying(false);
        const endPose = interpolateLiftSequence(waypoints, 1, inputs.mainBoomLength);
        onScrubPose(buildPatch(endPose));
        return;
      }
      progressRef.current = next;
      setProgress(next);
      const pose = interpolateLiftSequence(waypoints, next, inputs.mainBoomLength);
      onScrubPose(buildPatch(pose));
      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animId);
  }, [isPlaying, waypoints, isTelescopic, onScrubPose]);

  return (
    <section className="ef-panel stack">
      <div className="sec-head" style={{ marginBottom: 0 }}>
        <div className="ef-pair">
          <span className="ef-eyebrow slash">LIFT SEQUENCE</span>
          <h2>多步驟吊運全路徑模擬</h2>
        </div>

        <div className="chips" style={{ alignItems: 'center' }}>
          <span className={`ef-state ${pathAudit.hasDanger || !pathAudit.isAllSafe ? 'is-alert' : ''}`}>
            {pathAudit.hasDanger
              ? '路徑發現違規風險'
              : pathAudit.isAllSafe
                ? '全路徑合格'
                : '全路徑含臨界區'}
          </span>
          <span className="ef-field">
            峰值負載率 {pathAudit.peakUtilizationPct.toFixed(1)}%
            {pathAudit.minSiteClearance !== null
              ? ` │ 最小工地淨距 ${pathAudit.minSiteClearance.toFixed(2)}m`
              : ''}
          </span>
          <button
            type="button"
            className="ef-btn small"
            title={pathAudit.worstReason}
            onClick={() => {
              setIsPlaying(false);
              applyProgress(pathAudit.worstProgress);
            }}
          >
            跳至臨界點 {String(Math.round(pathAudit.worstProgress * 100)).padStart(3, '0')}%
          </button>
          <button
            type="button"
            className="ef-btn small go"
            onClick={() => {
              if (!isPlaying && progress >= 0.99) applyProgress(0);
              setIsPlaying((v) => !v);
            }}
          >
            {isPlaying ? '暫停模擬' : '播放全路徑'}
          </button>
        </div>
      </div>

      {/* Scrubber + 40-segment risk indicator */}
      <div className="seq-line">
        <div className="rng-top">
          <span className="ef-eyebrow">TRAJECTORY PROGRESS</span>
          <span className="ef-field">
            {String(Math.round(progress * 100)).padStart(3, '0')}% / 100%
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={progress}
          onChange={(e) => {
            setIsPlaying(false);
            applyProgress(parseFloat(e.target.value));
          }}
          aria-label="吊運路徑時間軸"
        />
        <div className="seq-risk" aria-hidden="true">
          {pathAudit.samples.map((s, idx) => (
            <i
              key={idx}
              data-l={
                s.verdictLevel === 'DANGER'
                  ? 'danger'
                  : s.verdictLevel === 'CAUTION'
                    ? 'caution'
                    : 'safe'
              }
            />
          ))}
        </div>
      </div>

      {/* 3 Waypoints */}
      <div className="g3">
        {waypoints.map((wp, idx) => {
          const targetP = wp.id === 'pick' ? 0 : wp.id === 'via' ? 0.515 : 1;
          return (
            <div key={wp.id} className="waypoint">
              <button
                type="button"
                className="main"
                onClick={() => {
                  setIsPlaying(false);
                  applyProgress(targetP);
                }}
              >
                <span className="nm">
                  <span className="ef-tag">No.0{idx + 1}</span> {wp.label.replace(/^\d+\.\s*/, '')}
                </span>
                <span className="ef-field">
                  R {wp.radius}m │ {wp.slewAngle}° │ H {wp.elevation}m
                  {isTelescopic && wp.boomLength !== undefined
                    ? ` │ L ${wp.boomLength.toFixed(1)}m`
                    : ''}
                </span>
              </button>
              <button
                type="button"
                className="ef-btn small"
                title={`將目前位置 (R=${inputs.workingRadius}m, ${inputs.slewAngle}°, H=${inputs.loadElevation}m${isTelescopic ? `, L=${inputs.mainBoomLength.toFixed(1)}m` : ''}) 寫入此步驟`}
                onClick={() => onCaptureCurrentToWaypoint(wp.id)}
              >
                設為當前
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
};
