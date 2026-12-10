import React, { useMemo } from 'react';
import { Html, Line } from '@react-three/drei';
import { CameraViewMode, SimulationInputs, SimulationResult, Vec3 } from '../../types/crane';
import { solveBoomGeometry } from '../../engine/calculator';
import { useScenePalette } from '../../theme/scenePalette';

interface EngineeringOverlays3DProps {
  sim: SimulationResult;
  inputs: SimulationInputs;
  viewMode: CameraViewMode;
  showEnvelope: boolean;
  showLabels: boolean;
  hideHtmlLabels?: boolean;
}

const DEG2RAD = Math.PI / 180;

function makeCirclePoints(radius: number, y = 0.02, segments = 72): Vec3[] {
  const pts: Vec3[] = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push([radius * Math.cos(a), y, radius * Math.sin(a)]);
  }
  return pts;
}

export const EngineeringOverlays3D: React.FC<EngineeringOverlays3DProps> = ({
  sim,
  inputs,
  viewMode,
  showEnvelope,
  showLabels,
  hideHtmlLabels = false,
}) => {
  const pal = useScenePalette();
  const slewRad = inputs.slewAngle * DEG2RAD;
  const traceColor = pal.theme === 'dark' ? pal.accent : pal.ink;

  const radiusRings = useMemo(() => {
    const maxRing = Math.ceil((sim.maxRadius + 10) / 10) * 10;
    const rings: { r: number; pts: Vec3[] }[] = [];
    for (let r = 10; r <= Math.min(90, maxRing); r += 10) {
      rings.push({ r, pts: makeCirclePoints(r, 0.015) });
    }
    return rings;
  }, [sim.maxRadius]);

  const tailSwingPts = useMemo(
    () => makeCirclePoints(sim.crane.tailSwing, 0.04, 64),
    [sim.crane.tailSwing]
  );

  const workingRadiusCirclePts = useMemo(
    () => makeCirclePoints(sim.clampedRadius, 0.03, 72),
    [sim.clampedRadius]
  );

  const trajectoryPts = useMemo(() => {
    const pts: Vec3[] = [];
    const steps = 36;
    for (let i = 0; i <= steps; i++) {
      const r = sim.minRadius + ((sim.maxRadius - sim.minRadius) * i) / steps;
      const g = solveBoomGeometry(
        sim.crane,
        inputs.mainBoomLength,
        sim.jib.length,
        sim.jibOffsetDeg,
        r
      );
      pts.push(g.jibTipLocal);
    }
    return pts;
  }, [sim.crane, inputs.mainBoomLength, sim.jib.length, sim.jibOffsetDeg, sim.minRadius, sim.maxRadius]);

  const midpoint = (a: Vec3, b: Vec3): Vec3 => [
    (a[0] + b[0]) / 2,
    (a[1] + b[1]) / 2,
    (a[2] + b[2]) / 2,
  ];

  const mainHot = sim.mainBoomClearance.distance < 1.0;
  const jibHot = sim.jibClearance !== null && sim.jibClearance.distance < 1.0;

  return (
    <group>
      {/* Polar Radius Rings */}
      {radiusRings.map(({ r, pts }) => (
        <group key={r}>
          <Line points={pts} color={pal.gridSection} lineWidth={1} transparent opacity={0.45} />
          {!hideHtmlLabels && showLabels && r % 20 === 0 && (
            <Html
              position={[r, 0.05, 0]}
              center
              zIndexRange={[15, 0]}
              style={{ pointerEvents: 'none' }}
            >
              <span className="t3 ghost">{r}m</span>
            </Html>
          )}
        </group>
      ))}

      {/* X & Z Reference Hairlines */}
      <Line
        points={[
          [-25, 0.01, 0],
          [85, 0.01, 0],
        ]}
        color={pal.gridSection}
        lineWidth={1.1}
      />
      <Line
        points={[
          [0, 0.01, -55],
          [0, 0.01, 55],
        ]}
        color={pal.gridSection}
        lineWidth={1.1}
      />

      {/* Tail-Swing Ring */}
      <Line
        points={tailSwingPts}
        color={traceColor}
        lineWidth={1.4}
        dashed
        dashSize={0.6}
        gapSize={0.4}
      />
      {!hideHtmlLabels && showLabels && viewMode === 'plan' && (
        <Html
          position={[-sim.crane.tailSwing, 0.1, 0]}
          center
          zIndexRange={[15, 0]}
          style={{ pointerEvents: 'none' }}
        >
          <span className="t3 dim">尾 {sim.crane.tailSwing}m</span>
        </Html>
      )}

      {/* Active Working Radius Circle */}
      <Line
        points={workingRadiusCirclePts}
        color={pal.mid}
        lineWidth={1.1}
        dashed
        dashSize={0.8}
        gapSize={0.5}
      />

      {/* Slewed Plane Engineering Dimensions & Dual Clearance Vectors */}
      <group rotation={[0, -slewRad, 0]}>
        <Line
          points={[
            [0, 0.05, 0],
            [sim.clampedRadius, 0.05, 0],
          ]}
          color={traceColor}
          lineWidth={2}
        />
        {!hideHtmlLabels && showLabels && (
          <Html
            position={[
              sim.clampedRadius * 0.5,
              0.25,
              viewMode === 'plan' ? -2.2 : 0,
            ]}
            center
            zIndexRange={[15, 0]}
            style={{ pointerEvents: 'none' }}
          >
            <span className="t3">
              R {sim.clampedRadius.toFixed(1)}m
            </span>
          </Html>
        )}

        {/* Vertical Plumb Drop Line */}
        {Math.abs(sim.loadBottomElevation) > 0.2 && viewMode !== 'plan' && (
          <group>
            <Line
              points={[
                [sim.clampedRadius, 0.05, 0],
                [sim.clampedRadius, sim.loadBottomElevation, 0],
              ]}
              color={traceColor}
              lineWidth={1.3}
              dashed
              dashSize={0.55}
              gapSize={0.4}
            />
            {!hideHtmlLabels && showLabels && Math.abs(sim.loadBottomElevation) >= 2.0 && (
              <Html
                position={[sim.clampedRadius + 0.6, sim.loadBottomElevation / 2, 0]}
                zIndexRange={[15, 0]}
                style={{ pointerEvents: 'none' }}
              >
                <span className="t3 dim">H {sim.loadBottomElevation.toFixed(1)}m</span>
              </Html>
            )}
          </group>
        )}

        {showEnvelope && (
          <group>
            {viewMode !== 'plan' && (
              <Line
                points={trajectoryPts}
                color={pal.soft}
                lineWidth={1.1}
                dashed
                dashSize={0.8}
                gapSize={0.6}
              />
            )}

            {/* Main Boom Shortest Clearance Vector */}
            <Line
              points={[
                sim.mainBoomClearance.onBoomLocal,
                sim.mainBoomClearance.onTargetLocal,
              ]}
              color={mainHot ? pal.accent : traceColor}
              lineWidth={mainHot ? 2.6 : 1.6}
              dashed
              dashSize={0.45}
              gapSize={0.3}
            />
            {!hideHtmlLabels && (mainHot || showLabels) && viewMode !== 'plan' && (
              <Html
                position={midpoint(
                  sim.mainBoomClearance.onBoomLocal,
                  sim.mainBoomClearance.onTargetLocal
                )}
                center
                zIndexRange={[15, 0]}
                style={{ pointerEvents: 'none' }}
              >
                <span className={mainHot ? 't3 hot' : 't3'}>
                  主 {sim.mainBoomClearance.distance.toFixed(2)}m
                </span>
              </Html>
            )}

            {/* Jib Shortest Clearance Vector */}
            {sim.jibClearance && (
              <group>
                <Line
                  points={[
                    sim.jibClearance.onBoomLocal,
                    sim.jibClearance.onTargetLocal,
                  ]}
                  color={jibHot ? pal.accent : pal.mid}
                  lineWidth={jibHot ? 2.5 : 1.5}
                  dashed
                  dashSize={0.45}
                  gapSize={0.3}
                />
                {!hideHtmlLabels && (jibHot || showLabels) && viewMode !== 'plan' && (
                  <Html
                    position={midpoint(
                      sim.jibClearance.onBoomLocal,
                      sim.jibClearance.onTargetLocal
                    )}
                    center
                    zIndexRange={[15, 0]}
                    style={{ pointerEvents: 'none' }}
                  >
                    <span className={jibHot ? 't3 hot' : 't3 dim'}>
                      副 {sim.jibClearance.distance.toFixed(2)}m
                    </span>
                  </Html>
                )}
              </group>
            )}
          </group>
        )}
      </group>
    </group>
  );
};
