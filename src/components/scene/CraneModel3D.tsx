import React, { useMemo, useState } from 'react';
import { Html, Line } from '@react-three/drei';
import * as THREE from 'three';
import { CameraViewMode, SimulationInputs, SimulationResult, Vec3 } from '../../types/crane';
import { useScenePalette } from '../../theme/scenePalette';
import { LatticeTruss3D } from './LatticeTruss3D';

interface CraneModel3DProps {
  sim: SimulationResult;
  inputs: SimulationInputs;
  viewMode: CameraViewMode;
  showEnvelope: boolean;
  showLabels: boolean;
  hideHtmlLabels?: boolean;
  isDraggingLoad: boolean;
  isDraggingBoomTip?: boolean;
  onLoadPointerDown: (e: any) => void;
  onBoomTipPointerDown?: (e: any) => void;
}

const DEG2RAD = Math.PI / 180;

const TelescopicBoom3D: React.FC<{
  length: number;
  minLength: number;
  maxLength: number;
  baseWidth: number;
  bodyColor: string;
  collarColor: string;
  accentColor: string;
  showEnvelope: boolean;
  isDraggingBoomTip?: boolean;
  hideHtmlLabels?: boolean;
  onBoomTipPointerDown?: (e: any) => void;
}> = ({
  length,
  minLength,
  maxLength,
  baseWidth,
  bodyColor,
  collarColor,
  accentColor,
  showEnvelope,
  isDraggingBoomTip = false,
  hideHtmlLabels = false,
  onBoomTipPointerDown,
}) => {
  const [hoveredTip, setHoveredTip] = useState(false);
  const stages = 4;
  // Base boom stays fixed around minLength; inner 3 stages physically telescope out as length increases
  const baseLen = Math.max(4, minLength * 0.96);
  const extSpan = Math.max(0.01, maxLength - minLength);
  const extRatio = Math.max(0, Math.min(1, (length - minLength) / extSpan));
  const stageStroke = (length - baseLen) / (stages - 1);

  return (
    <group>
      {Array.from({ length: stages }).map((_, idx) => {
        const scale = 1 - idx * 0.14;
        const w = baseWidth * scale;
        const segLen = idx === 0 ? baseLen : Math.max(1.2, baseLen * 0.92);
        const endX = idx === 0 ? baseLen : baseLen + idx * stageStroke;
        const centerX = endX - segLen / 2;
        if (idx > 0 && extRatio < 0.015) return null;
        return (
          <group key={idx} position={[centerX, 0, 0]}>
            <mesh castShadow>
              <boxGeometry args={[segLen, w, w * 0.88]} />
              <meshStandardMaterial color={bodyColor} metalness={0.28} roughness={0.55} />
            </mesh>
            <mesh position={[segLen / 2 - 0.12, 0, 0]}>
              <boxGeometry args={[0.26, w * 1.05, w * 0.93]} />
              <meshStandardMaterial color={collarColor} metalness={0.35} roughness={0.5} />
            </mesh>
          </group>
        );
      })}

      {/* Boom Head Sheave + Interactive Telescopic Drag Handle */}
      <group
        position={[length, 0, 0]}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHoveredTip(true);
          document.body.style.cursor = 'grab';
        }}
        onPointerOut={() => {
          setHoveredTip(false);
          if (!isDraggingBoomTip) document.body.style.cursor = 'auto';
        }}
        onPointerDown={(e) => {
          e.stopPropagation();
          onBoomTipPointerDown?.(e);
        }}
      >
        <mesh position={[0, -baseWidth * 0.18, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[baseWidth * 0.34, baseWidth * 0.34, baseWidth * 0.42, 16]} />
          <meshStandardMaterial
            color={hoveredTip || isDraggingBoomTip ? accentColor : collarColor}
            metalness={0.4}
            roughness={0.45}
          />
        </mesh>
        {/* Subtle telescopic drag ring on boom tip */}
        <mesh rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[baseWidth * 0.56, 0.065, 10, 24]} />
          <meshBasicMaterial
            color={accentColor}
            transparent
            opacity={hoveredTip || isDraggingBoomTip ? 0.95 : 0.45}
          />
        </mesh>
        {!hideHtmlLabels && (hoveredTip || isDraggingBoomTip) && (
          <Html position={[0.9, 0.9, 0]} center zIndexRange={[30, 0]} style={{ pointerEvents: 'none' }}>
            <span className="t3 alert">伸縮臂 {length.toFixed(1)}m · 拖曳調整</span>
          </Html>
        )}
      </group>

      {showEnvelope && (
        <mesh position={[length / 2, 0, 0]}>
          <boxGeometry args={[length, baseWidth, baseWidth]} />
          <meshBasicMaterial color={collarColor} transparent opacity={0.05} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
};

export const CraneModel3D: React.FC<CraneModel3DProps> = ({
  sim,
  inputs,
  viewMode,
  showEnvelope,
  showLabels,
  hideHtmlLabels = false,
  isDraggingLoad,
  isDraggingBoomTip = false,
  onLoadPointerDown,
  onBoomTipPointerDown,
}) => {
  const pal = useScenePalette();
  const [hoveredLoad, setHoveredLoad] = useState(false);
  const { crane, cw, jib, hook } = sim;
  const slewRad = inputs.slewAngle * DEG2RAD;
  const mainBoomRad = sim.mainBoomAngleDeg * DEG2RAD;
  const jibRelativeRad = -sim.jibOffsetDeg * DEG2RAD;
  const loadYawRad = inputs.loadYaw * DEG2RAD;

  const isCrawler = crane.isCrawler ?? crane.isLattice;
  const scaleFactor = crane.maxCap >= 200 ? 1.25 : crane.maxCap >= 100 ? 1.05 : 0.88;
  const trackLen = isCrawler ? Math.max(5.5, crane.tailSwing * 1.45) : 0;
  const trackGauge = isCrawler ? Math.max(3.6, crane.boomWidth * 2.8) : 0;
  const carrierLen = !isCrawler
    ? crane.maxCap >= 200
      ? 13.5
      : crane.maxCap >= 100
        ? 11.4
        : 9.6
    : 0;
  const outriggerSpan = !isCrawler
    ? crane.maxCap >= 200
      ? 8.4
      : crane.maxCap >= 100
        ? 7.2
        : 6.3
    : 0;

  // Endfield strict rule: NO red/green status traffic lights.
  // Normal cargo uses paper/steel fill + ink edge; caution/danger/dragging lights up with the single signal accent!
  const isLoadAlert = sim.verdictLevel !== 'SAFE';
  const loadFillColor = isLoadAlert || isDraggingLoad ? pal.accent : pal.panel;
  const loadEdgeColor = pal.ink;

  const riggingSegments = useMemo(() => {
    const r = sim.clampedRadius;
    const hookPt: Vec3 = [r, sim.hookElevation, 0];
    const topY = sim.loadTopElevation;
    const beamY = sim.beamElevation;

    const cosY = Math.cos(loadYawRad);
    const sinY = Math.sin(loadYawRad);
    const rotPt = (lx: number, y: number, lz: number): Vec3 => [
      r + lx * cosY - lz * sinY,
      y,
      lx * sinY + lz * cosY,
    ];

    const dx = sim.radialSpan / 2;
    const dz = sim.lateralSpan / 2;

    let lugOffsets: [number, number][] = [];
    if (inputs.slingLegs === 1) {
      lugOffsets = [[0, 0]];
    } else if (inputs.slingLegs === 2) {
      lugOffsets = [
        [-dx, 0],
        [dx, 0],
      ];
    } else if (inputs.slingLegs === 3) {
      const rad = Math.max(dx, dz);
      lugOffsets = [
        [rad, 0],
        [-rad * 0.5, rad * 0.866],
        [-rad * 0.5, -rad * 0.866],
      ];
    } else {
      lugOffsets = [
        [-dx, -dz],
        [-dx, dz],
        [dx, -dz],
        [dx, dz],
      ];
    }

    const lines: [Vec3, Vec3][] = [];
    if (inputs.beamType === 'none' || inputs.slingLegs === 1) {
      for (const [lx, lz] of lugOffsets) {
        lines.push([hookPt, rotPt(lx, topY, lz)]);
      }
    } else if (inputs.beamType === 'spreader') {
      for (const [lx, lz] of lugOffsets) {
        const bPt = rotPt(lx, beamY, lz);
        const lPt = rotPt(lx, topY, lz);
        lines.push([hookPt, bPt]);
        lines.push([bPt, lPt]);
      }
    } else {
      const beamCenter: Vec3 = [r, beamY, 0];
      lines.push([hookPt, beamCenter]);
      for (const [lx, lz] of lugOffsets) {
        const bPt = rotPt(lx, beamY, lz);
        const lPt = rotPt(lx, topY, lz);
        lines.push([bPt, lPt]);
      }
    }
    return { lines };
  }, [
    sim.clampedRadius,
    sim.hookElevation,
    sim.loadTopElevation,
    sim.beamElevation,
    sim.radialSpan,
    sim.lateralSpan,
    inputs.slingLegs,
    inputs.beamType,
    loadYawRad,
  ]);

  const aFrameTop: Vec3 = [-1.8 * scaleFactor, crane.pivotHeightY + 4.2 * scaleFactor, 0];
  const chassisDark = pal.theme === 'dark' ? '#2c2b27' : '#262624';
  const bodyTone = pal.theme === 'dark' ? '#4a4842' : '#d8d4c7';

  return (
    <group>
      {/* ==================== 1. UNDERCARRIAGE / CHASSIS ==================== */}
      {isCrawler ? (
        <group>
          {[-trackGauge / 2, trackGauge / 2].map((zPos, i) => (
            <group key={i} position={[0, 0.58 * scaleFactor, zPos]}>
              <mesh castShadow receiveShadow>
                <boxGeometry args={[trackLen, 1.15 * scaleFactor, 1.05 * scaleFactor]} />
                <meshStandardMaterial color={chassisDark} metalness={0.3} roughness={0.7} />
              </mesh>
              {[-trackLen / 2, trackLen / 2].map((xEnd, j) => (
                <mesh key={j} position={[xEnd, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry
                    args={[0.57 * scaleFactor, 0.57 * scaleFactor, 1.06 * scaleFactor, 18]}
                  />
                  <meshStandardMaterial color={chassisDark} metalness={0.35} roughness={0.6} />
                </mesh>
              ))}
            </group>
          ))}
          <mesh position={[0, 0.9 * scaleFactor, 0]} castShadow>
            <boxGeometry args={[3.6 * scaleFactor, 0.85 * scaleFactor, trackGauge - 0.8]} />
            <meshStandardMaterial color={chassisDark} metalness={0.3} roughness={0.65} />
          </mesh>
        </group>
      ) : (
        <group>
          <mesh position={[0.4, 1.05, 0]} castShadow receiveShadow>
            <boxGeometry args={[carrierLen, 0.85, 2.75]} />
            <meshStandardMaterial color={bodyTone} metalness={0.2} roughness={0.6} />
          </mesh>
          <mesh position={[carrierLen / 2 - 0.8, 1.65, 0]} castShadow>
            <boxGeometry args={[2.1, 1.35, 2.68]} />
            <meshStandardMaterial color={bodyTone} metalness={0.2} roughness={0.55} />
          </mesh>
          <mesh position={[carrierLen / 2 + 0.26, 1.82, 0]}>
            <boxGeometry args={[0.06, 0.68, 2.35]} />
            <meshStandardMaterial color={chassisDark} />
          </mesh>

          {Array.from({ length: crane.maxCap >= 100 ? 5 : 3 }).map((_, axIdx, arr) => {
            const span = carrierLen - 3.4;
            const xAx = -span / 2 + (span * axIdx) / Math.max(1, arr.length - 1);
            return [-1.42, 1.42].map((zWheel, sideIdx) => (
              <mesh
                key={`${axIdx}-${sideIdx}`}
                position={[xAx, 0.72, zWheel]}
                rotation={[Math.PI / 2, 0, 0]}
              >
                <cylinderGeometry args={[0.62, 0.62, 0.44, 20]} />
                <meshStandardMaterial color="#191918" roughness={0.85} />
              </mesh>
            ));
          })}

          {[
            [-carrierLen * 0.34, -outriggerSpan / 2],
            [-carrierLen * 0.34, outriggerSpan / 2],
            [carrierLen * 0.28, -outriggerSpan / 2],
            [carrierLen * 0.28, outriggerSpan / 2],
          ].map(([ox, oz], idx) => (
            <group key={idx}>
              <mesh position={[ox, 0.92, oz / 2]}>
                <boxGeometry args={[0.42, 0.36, Math.abs(oz)]} />
                <meshStandardMaterial color={chassisDark} metalness={0.4} roughness={0.5} />
              </mesh>
              <mesh position={[ox, 0.52, oz]}>
                <cylinderGeometry args={[0.16, 0.18, 0.95, 14]} />
                <meshStandardMaterial color={pal.mid} metalness={0.5} roughness={0.35} />
              </mesh>
              <mesh position={[ox, 0.06, oz]} receiveShadow>
                <boxGeometry args={[1.45, 0.12, 1.45]} />
                <meshStandardMaterial color={pal.fill} roughness={0.75} />
              </mesh>
            </group>
          ))}
        </group>
      )}

      {/* ==================== 2. SLEWING SUPERSTRUCTURE + BOOM + JIB + LOAD ==================== */}
      <group rotation={[0, -slewRad, 0]}>
        <mesh position={[0, 1.38 * scaleFactor, 0]}>
          <cylinderGeometry args={[1.45 * scaleFactor, 1.55 * scaleFactor, 0.36, 24]} />
          <meshStandardMaterial color={chassisDark} metalness={0.4} roughness={0.5} />
        </mesh>

        {/* Upper Machinery Housing with crisp ink wireframe edge */}
        <group position={[-1.05 * scaleFactor, 2.1 * scaleFactor, 0]}>
          <mesh castShadow>
            <boxGeometry args={[4.6 * scaleFactor, 1.45 * scaleFactor, 2.65 * scaleFactor]} />
            <meshStandardMaterial color={bodyTone} metalness={0.2} roughness={0.58} />
          </mesh>
          <lineSegments>
            <edgesGeometry
              args={[
                new THREE.BoxGeometry(
                  4.6 * scaleFactor,
                  1.45 * scaleFactor,
                  2.65 * scaleFactor
                ),
              ]}
            />
            <lineBasicMaterial color={pal.ink} />
          </lineSegments>
        </group>

        {/* Operator Cab */}
        <group position={[1.15 * scaleFactor, 2.28 * scaleFactor, 1.55 * scaleFactor]}>
          <mesh castShadow>
            <boxGeometry args={[1.85, 1.55, 1.05]} />
            <meshStandardMaterial color={chassisDark} metalness={0.3} roughness={0.5} />
          </mesh>
        </group>

        {/* Counterweight Stack with Endfield Signal Stripe */}
        <group position={[-crane.tailSwing + 0.85, 2.25 * scaleFactor, 0]}>
          <mesh castShadow>
            <boxGeometry
              args={[
                1.7,
                Math.max(1.1, Math.min(2.4, 0.9 + cw.factor * 1.1)) * scaleFactor,
                2.95 * scaleFactor,
              ]}
            />
            <meshStandardMaterial color={chassisDark} metalness={0.35} roughness={0.6} />
          </mesh>
          <mesh position={[-0.86, 0, 0]}>
            <boxGeometry args={[0.05, 0.32, 2.85 * scaleFactor]} />
            <meshBasicMaterial color={pal.accent} />
          </mesh>
          {!hideHtmlLabels && showLabels && viewMode !== '3d' && (
            <Html
              position={[0, 1.35 * scaleFactor, 0]}
              center
              zIndexRange={[15, 0]}
              style={{ pointerEvents: 'none' }}
            >
              <span className="t3 dim">{cw.weight}t</span>
            </Html>
          )}
        </group>

        {/* Lattice A-Frame Gantry & Pendant Ropes */}
        {crane.isLattice && (
          <group>
            <Line
              points={[
                [0.4, crane.pivotHeightY, -0.9],
                [aFrameTop[0], aFrameTop[1], -0.45],
                [-crane.tailSwing + 1.4, 2.4 * scaleFactor, -0.9],
              ]}
              color={pal.steel}
              lineWidth={2}
            />
            <Line
              points={[
                [0.4, crane.pivotHeightY, 0.9],
                [aFrameTop[0], aFrameTop[1], 0.45],
                [-crane.tailSwing + 1.4, 2.4 * scaleFactor, 0.9],
              ]}
              color={pal.steel}
              lineWidth={2}
            />
            {[-0.45, 0.45].map((zOff, idx) => (
              <Line
                key={idx}
                points={[
                  [aFrameTop[0], aFrameTop[1], zOff],
                  [sim.mainTipLocal[0], sim.mainTipLocal[1], zOff * 1.2],
                ]}
                color={pal.mid}
                lineWidth={1.2}
              />
            ))}
          </group>
        )}

        {/* Hydraulic Luffing Cylinder */}
        {!crane.isLattice && (
          <Line
            points={[
              [crane.pivotOffsetX + 1.5, crane.pivotHeightY - 0.65, 0],
              [
                crane.pivotOffsetX +
                  Math.min(8.5, inputs.mainBoomLength * 0.36) * Math.cos(mainBoomRad),
                crane.pivotHeightY +
                  Math.min(8.5, inputs.mainBoomLength * 0.36) * Math.sin(mainBoomRad) -
                  crane.boomWidth * 0.35,
                0,
              ],
            ]}
            color={pal.steel}
            lineWidth={4.5}
          />
        )}

        {/* ==================== 3. MAIN BOOM + FLY/FIXED JIB ==================== */}
        <group
          position={[crane.pivotOffsetX, crane.pivotHeightY, 0]}
          rotation={[0, 0, mainBoomRad]}
        >
          {crane.isLattice ? (
            <LatticeTruss3D
              length={inputs.mainBoomLength}
              width={crane.boomWidth}
              chordColor={pal.steel}
              lacingColor={pal.steel}
              showEnvelope={showEnvelope}
            />
          ) : (
            <TelescopicBoom3D
              length={inputs.mainBoomLength}
              minLength={Math.min(...crane.mainBooms)}
              maxLength={Math.max(...crane.mainBooms)}
              baseWidth={crane.boomWidth}
              bodyColor={bodyTone}
              collarColor={pal.ink}
              accentColor={pal.accent}
              showEnvelope={showEnvelope}
              isDraggingBoomTip={isDraggingBoomTip}
              hideHtmlLabels={hideHtmlLabels}
              onBoomTipPointerDown={onBoomTipPointerDown}
            />
          )}

          {!hideHtmlLabels && showLabels && viewMode !== 'plan' && (
            <Html
              position={[inputs.mainBoomLength * 0.45, -crane.boomWidth * 1.05, 0]}
              center
              zIndexRange={[15, 0]}
              style={{ pointerEvents: 'none' }}
            >
              <span className="t3">{sim.mainBoomAngleDeg.toFixed(1)}°</span>
            </Html>
          )}

          {jib.length > 0 && (
            <group position={[inputs.mainBoomLength, 0, 0]} rotation={[0, 0, jibRelativeRad]}>
              <LatticeTruss3D
                length={jib.length}
                width={crane.jibWidth}
                chordColor={pal.mid}
                lacingColor={pal.mid}
                showEnvelope={showEnvelope}
              />

              <Line
                points={[
                  [0, 0, 0],
                  [-0.6, Math.max(2.2, jib.length * 0.14), 0],
                  [jib.length, 0, 0],
                ]}
                color={pal.mid}
                lineWidth={1.4}
              />
              <Line
                points={[
                  [-0.6, Math.max(2.2, jib.length * 0.14), 0],
                  [-Math.min(5, inputs.mainBoomLength * 0.25), 0.5, 0],
                ]}
                color={pal.mid}
                lineWidth={1.3}
              />

              {!hideHtmlLabels && showLabels && viewMode !== 'plan' && (
                <Html
                  position={[jib.length * 0.5, crane.jibWidth * 1.2, 0]}
                  center
                  zIndexRange={[15, 0]}
                  style={{ pointerEvents: 'none' }}
                >
                  <span className="t3 dim">{sim.jibAngleDeg.toFixed(1)}°</span>
                </Html>
              )}
            </group>
          )}
        </group>

        {/* ==================== 4. HOIST ROPE, HOOK BLOCK & RIGGING ==================== */}
        {[-0.1, 0.1].map((xOff, idx) => (
          <Line
            key={idx}
            points={[
              [sim.sheaveLocal[0] + xOff, sim.sheaveLocal[1], 0],
              [sim.clampedRadius + xOff, sim.hookElevation + hook.height, 0],
            ]}
            color={pal.ink}
            lineWidth={1.5}
          />
        ))}

        {/* 3D Hook Block (Signal Accent so hook position reads immediately) */}
        <group position={[sim.clampedRadius, sim.hookElevation, 0]}>
          <mesh position={[0, hook.height * 0.62, 0]} castShadow>
            <boxGeometry args={[0.48, hook.height * 0.65, 0.36]} />
            <meshStandardMaterial color={pal.accent} metalness={0.2} roughness={0.5} />
          </mesh>
          <mesh position={[0, hook.height * 0.16, 0]}>
            <cylinderGeometry args={[0.09, 0.13, hook.height * 0.32, 12]} />
            <meshStandardMaterial color={pal.ink} metalness={0.5} roughness={0.4} />
          </mesh>
        </group>

        {/* 3D Sling Legs */}
        {riggingSegments.lines.map(([pA, pB], idx) => (
          <Line
            key={idx}
            points={[pA, pB]}
            color={
              sim.isSlingAngleViolation || sim.isSlingOverload || sim.isSlingAngleCaution
                ? pal.accent
                : pal.ink
            }
            lineWidth={2.0}
          />
        ))}

        {/* 3D Spreader Beam or Lifting Beam */}
        {inputs.beamType !== 'none' && inputs.slingLegs > 1 && (
          <group
            position={[sim.clampedRadius, sim.beamElevation, 0]}
            rotation={[0, -loadYawRad, 0]}
          >
            {inputs.slingLegs === 4 && inputs.beamType === 'spreader' ? (
              <group>
                {[-sim.lateralSpan / 2, sim.lateralSpan / 2].map((zOff, i) => (
                  <mesh key={`lon-${i}`} position={[0, 0, zOff]} castShadow>
                    <boxGeometry args={[sim.radialSpan + 0.25, 0.22, 0.22]} />
                    <meshStandardMaterial color={pal.ink} metalness={0.35} roughness={0.5} />
                  </mesh>
                ))}
                {[-sim.radialSpan / 2, sim.radialSpan / 2].map((xOff, i) => (
                  <mesh key={`lat-${i}`} position={[xOff, 0, 0]} castShadow>
                    <boxGeometry args={[0.22, 0.22, sim.lateralSpan + 0.25]} />
                    <meshStandardMaterial color={pal.ink} metalness={0.35} roughness={0.5} />
                  </mesh>
                ))}
              </group>
            ) : inputs.slingLegs === 4 && inputs.beamType === 'lifting_beam' ? (
              /* H-Frame Center Lifting Beam: heavy center spine + 2 transverse end cross-arms */
              <group>
                {/* Center main spine beam */}
                <mesh castShadow>
                  <boxGeometry args={[sim.radialSpan + 0.3, 0.36, 0.26]} />
                  <meshStandardMaterial color={pal.ink} metalness={0.35} roughness={0.5} />
                </mesh>
                {/* Center top lifting padeye */}
                <mesh position={[0, 0.24, 0]}>
                  <boxGeometry args={[0.26, 0.16, 0.12]} />
                  <meshStandardMaterial color={pal.accent} metalness={0.3} roughness={0.45} />
                </mesh>
                {/* Two transverse cross-arms at x = ±radialSpan/2 */}
                {[-sim.radialSpan / 2, sim.radialSpan / 2].map((xOff, i) => (
                  <mesh key={`h-arm-${i}`} position={[xOff, -0.04, 0]} castShadow>
                    <boxGeometry args={[0.24, 0.28, sim.lateralSpan + 0.28]} />
                    <meshStandardMaterial color={pal.ink} metalness={0.35} roughness={0.5} />
                  </mesh>
                ))}
                {/* 4 Corner shackle lugs connecting to vertical drop slings */}
                {[-sim.radialSpan / 2, sim.radialSpan / 2].flatMap((xOff) =>
                  [-sim.lateralSpan / 2, sim.lateralSpan / 2].map((zOff) => (
                    <mesh key={`lug-${xOff}-${zOff}`} position={[xOff, -0.2, zOff]}>
                      <boxGeometry args={[0.14, 0.14, 0.14]} />
                      <meshStandardMaterial color={pal.accent} metalness={0.3} roughness={0.45} />
                    </mesh>
                  ))
                )}
              </group>
            ) : inputs.slingLegs === 3 ? (
              /* 3-Point Triangular / T-Frame Beam */
              (() => {
                const rad = Math.max(sim.radialSpan / 2, sim.lateralSpan / 2);
                const rearX = -rad * 0.5;
                const halfRearZ = rad * 0.866;
                return (
                  <group>
                    {/* Main spine from rearX to +rad */}
                    <mesh position={[(rad + rearX) / 2, 0, 0]} castShadow>
                      <boxGeometry
                        args={[
                          rad - rearX + 0.25,
                          inputs.beamType === 'lifting_beam' ? 0.34 : 0.22,
                          0.24,
                        ]}
                      />
                      <meshStandardMaterial color={pal.ink} metalness={0.35} roughness={0.5} />
                    </mesh>
                    {/* Rear transverse cross-arm */}
                    <mesh position={[rearX, -0.02, 0]} castShadow>
                      <boxGeometry
                        args={[
                          0.22,
                          inputs.beamType === 'lifting_beam' ? 0.28 : 0.22,
                          halfRearZ * 2 + 0.25,
                        ]}
                      />
                      <meshStandardMaterial color={pal.ink} metalness={0.35} roughness={0.5} />
                    </mesh>
                  </group>
                );
              })()
            ) : (
              <mesh castShadow>
                <boxGeometry
                  args={[
                    sim.radialSpan + 0.3,
                    inputs.beamType === 'lifting_beam' ? 0.36 : 0.22,
                    0.26,
                  ]}
                />
                <meshStandardMaterial color={pal.ink} metalness={0.35} roughness={0.5} />
              </mesh>
            )}
          </group>
        )}

        {/* ==================== 5. INTERACTIVE 3D LOAD CARGO BOX ==================== */}
        <group
          position={[
            sim.clampedRadius,
            sim.loadBottomElevation + inputs.loadHeight / 2,
            0,
          ]}
          rotation={[0, -loadYawRad, 0]}
        >
          <mesh
            castShadow
            receiveShadow
            onPointerDown={onLoadPointerDown}
            onPointerOver={(e) => {
              e.stopPropagation();
              setHoveredLoad(true);
              document.body.style.cursor = 'grab';
            }}
            onPointerOut={() => {
              setHoveredLoad(false);
              if (!isDraggingLoad) document.body.style.cursor = 'auto';
            }}
          >
            <boxGeometry args={[inputs.loadLength, inputs.loadHeight, inputs.loadWidth]} />
            <meshStandardMaterial
              color={loadFillColor}
              transparent
              opacity={isLoadAlert || isDraggingLoad ? 0.72 : 0.62}
              roughness={0.5}
              metalness={0.1}
            />
          </mesh>

          <lineSegments>
            <edgesGeometry
              args={[
                new THREE.BoxGeometry(inputs.loadLength, inputs.loadHeight, inputs.loadWidth),
              ]}
            />
            <lineBasicMaterial color={loadEdgeColor} />
          </lineSegments>

          {!hideHtmlLabels && (hoveredLoad || isDraggingLoad || showLabels) && (
            <Html
              position={[0, inputs.loadHeight / 2 + 0.65, 0]}
              center
              zIndexRange={[15, 0]}
              style={{ pointerEvents: 'none' }}
            >
              <span className={isLoadAlert ? 't3 hot' : 't3'}>
                {hoveredLoad || isDraggingLoad
                  ? `${inputs.loadWeight.toFixed(1)}t │ R ${sim.clampedRadius.toFixed(1)}m │ H ${sim.loadBottomElevation.toFixed(1)}m`
                  : `${inputs.loadWeight.toFixed(1)}t`}
              </span>
            </Html>
          )}
        </group>

        {/* Ground / Pit-Floor Shadow Footprint Projection of Load */}
        <group
          position={[
            sim.clampedRadius,
            sim.loadBottomElevation < 0 ? sim.loadBottomElevation + 0.03 : 0.03,
            0,
          ]}
          rotation={[0, -loadYawRad, 0]}
        >
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[inputs.loadLength, inputs.loadWidth]} />
            <meshBasicMaterial
              color={pal.ink}
              transparent
              opacity={0.1}
              side={THREE.DoubleSide}
            />
          </mesh>
          <Line
            points={[
              [-inputs.loadLength / 2, 0, -inputs.loadWidth / 2],
              [inputs.loadLength / 2, 0, -inputs.loadWidth / 2],
              [inputs.loadLength / 2, 0, inputs.loadWidth / 2],
              [-inputs.loadLength / 2, 0, inputs.loadWidth / 2],
              [-inputs.loadLength / 2, 0, -inputs.loadWidth / 2],
            ]}
            color={pal.ink}
            lineWidth={1.2}
            dashed
            dashSize={0.5}
            gapSize={0.35}
          />
        </group>
      </group>
    </group>
  );
};
