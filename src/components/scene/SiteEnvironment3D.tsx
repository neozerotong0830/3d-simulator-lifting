import React, { useMemo, useState } from 'react';
import { Html, Line } from '@react-three/drei';
import * as THREE from 'three';
import {
  CameraViewMode,
  GroundWindInputs,
  LiftWaypoint,
  PathAuditSummary,
  SiteObstacle,
  SimulationInputs,
  SimulationResult,
  Vec3,
} from '../../types/crane';
import { interpolateLiftSequence, slewedLocalToWorld } from '../../engine/siteAndGroundEngine';
import { useScenePalette } from '../../theme/scenePalette';

interface SiteEnvironment3DProps {
  sim: SimulationResult;
  inputs: SimulationInputs;
  obstacles: SiteObstacle[];
  selectedObstacleId: string | null;
  waypoints: LiftWaypoint[];
  pathAudit: PathAuditSummary;
  groundWindInputs: GroundWindInputs;
  viewMode: CameraViewMode;
  showLiftPath: boolean;
  showGroundPressure: boolean;
  showLabels: boolean;
  hideHtmlLabels?: boolean;
  onObstaclePointerDown: (e: any, obstacleId: string) => void;
}

const DEG2RAD = Math.PI / 180;

export const SiteEnvironment3D: React.FC<SiteEnvironment3DProps> = ({
  sim,
  inputs,
  obstacles,
  selectedObstacleId,
  waypoints,
  pathAudit,
  groundWindInputs,
  viewMode,
  showLiftPath,
  showGroundPressure,
  showLabels,
  hideHtmlLabels = false,
  onObstaclePointerDown,
}) => {
  const pal = useScenePalette();
  const [hoveredObsId, setHoveredObsId] = useState<string | null>(null);
  const traceColor = pal.theme === 'dark' ? pal.accent : pal.ink;

  const pathPointsWorld = useMemo(() => {
    const pts: Vec3[] = [];
    const steps = 48;
    for (let i = 0; i <= steps; i++) {
      const pose = interpolateLiftSequence(waypoints, i / steps);
      const centerLocal: Vec3 = [pose.radius, pose.elevation + inputs.loadHeight / 2, 0];
      pts.push(slewedLocalToWorld(centerLocal, pose.slewAngle));
    }
    return pts;
  }, [waypoints, inputs.loadHeight]);

  const hitByObsId = useMemo(() => {
    const map = new Map<string, number>();
    for (const h of sim.siteCheck.hits) {
      map.set(h.obstacleId, h.effectiveClearance);
    }
    return map;
  }, [sim.siteCheck.hits]);

  const worstHit = sim.siteCheck.worstHit;

  return (
    <group>
      {/* ==================== 1. 3D SITE OBSTACLES ==================== */}
      {obstacles.map((obs) => {
        const rotRad = obs.rotationDeg * DEG2RAD;
        const clearance = hitByObsId.get(obs.id);
        const isAlert = clearance !== undefined && clearance < 1.0;
        const isSelected = selectedObstacleId === obs.id;
        const isHovered = hoveredObsId === obs.id;

        if (obs.kind === 'building' || obs.kind === 'wall') {
          const fillColor = isAlert ? pal.accent : pal.fill;
          const edgeColor = pal.ink;

          return (
            <group
              key={obs.id}
              position={[obs.x, 0, obs.z]}
              rotation={[0, -rotRad, 0]}
            >
              <mesh
                position={[0, obs.height / 2, 0]}
                castShadow
                receiveShadow
                onPointerDown={(e) => onObstaclePointerDown(e, obs.id)}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  setHoveredObsId(obs.id);
                  document.body.style.cursor = 'move';
                }}
                onPointerOut={() => {
                  setHoveredObsId((cur) => (cur === obs.id ? null : cur));
                  document.body.style.cursor = 'auto';
                }}
              >
                <boxGeometry args={[obs.length, obs.height, obs.width]} />
                <meshStandardMaterial
                  color={fillColor}
                  transparent
                  opacity={isAlert ? 0.72 : 0.76}
                  roughness={0.75}
                  metalness={0.08}
                />
              </mesh>

              <lineSegments position={[0, obs.height / 2, 0]}>
                <edgesGeometry args={[new THREE.BoxGeometry(obs.length, obs.height, obs.width)]} />
                <lineBasicMaterial color={edgeColor} />
              </lineSegments>

              {obs.safetyBuffer > 0 && (
                <mesh position={[0, (obs.height + obs.safetyBuffer) / 2, 0]}>
                  <boxGeometry
                    args={[
                      obs.length + obs.safetyBuffer * 2,
                      obs.height + obs.safetyBuffer,
                      obs.width + obs.safetyBuffer * 2,
                    ]}
                  />
                  <meshBasicMaterial
                    color={pal.accent}
                    transparent
                    opacity={0.12}
                    depthWrite={false}
                  />
                </mesh>
              )}

              {!hideHtmlLabels && (isHovered || isSelected) && (
                <Html
                  position={[0, obs.height + 0.7, 0]}
                  center
                  zIndexRange={[15, 0]}
                  style={{ pointerEvents: 'none' }}
                >
                  <span className={isAlert ? 't3 hot' : 't3'}>
                    {obs.name.split('(')[0].trim()} │ {obs.height}m
                    {clearance !== undefined ? ` │ 淨距 ${clearance.toFixed(2)}m` : ''}
                  </span>
                </Html>
              )}
            </group>
          );
        }

        if (obs.kind === 'powerline') {
          const halfSpan = obs.width / 2;
          const zoneRadius = Math.max(0.5, obs.safetyBuffer);
          return (
            <group
              key={obs.id}
              position={[obs.x, 0, obs.z]}
              rotation={[0, -rotRad, 0]}
            >
              {[-halfSpan, halfSpan].map((pz, idx) => (
                <group key={idx} position={[0, 0, pz]}>
                  <mesh
                    position={[0, obs.height / 2, 0]}
                    onPointerDown={(e) => onObstaclePointerDown(e, obs.id)}
                  >
                    <cylinderGeometry args={[0.18, 0.34, obs.height, 8]} />
                    <meshStandardMaterial color={pal.steel} metalness={0.4} roughness={0.5} />
                  </mesh>
                  <mesh position={[0, obs.height - 0.3, 0]}>
                    <boxGeometry args={[2.2, 0.16, 0.16]} />
                    <meshStandardMaterial color={pal.ink} />
                  </mesh>
                </group>
              ))}

              {[-0.85, 0, 0.85].map((xOff, idx) => (
                <Line
                  key={idx}
                  points={[
                    [xOff, obs.height, -halfSpan],
                    [xOff, obs.height - 0.35, 0],
                    [xOff, obs.height, halfSpan],
                  ]}
                  color={pal.ink}
                  lineWidth={1.8}
                />
              ))}

              <mesh
                position={[0, obs.height, 0]}
                rotation={[Math.PI / 2, 0, 0]}
                onPointerDown={(e) => onObstaclePointerDown(e, obs.id)}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  setHoveredObsId(obs.id);
                }}
                onPointerOut={() => setHoveredObsId((cur) => (cur === obs.id ? null : cur))}
              >
                <cylinderGeometry args={[zoneRadius, zoneRadius, obs.width, 24, 1, true]} />
                <meshBasicMaterial
                  color={pal.accent}
                  transparent
                  opacity={isAlert ? 0.32 : 0.14}
                  side={THREE.DoubleSide}
                  depthWrite={false}
                />
              </mesh>

              {!hideHtmlLabels && (isHovered || isSelected || isAlert || showLabels) && (
                <Html
                  position={[0, obs.height + zoneRadius + 0.6, 0]}
                  center
                  zIndexRange={[15, 0]}
                  style={{ pointerEvents: 'none' }}
                >
                  <span className={isAlert ? 't3 hot' : 't3'}>
                    電線 {obs.height}m │ 禁區 {obs.safetyBuffer}m
                  </span>
                </Html>
              )}
            </group>
          );
        }

        if (obs.kind === 'excavation') {
          const depth = Math.max(0.5, obs.height);
          const pitFloor = pal.theme === 'dark' ? '#0d0d0b' : '#cfcbbd';
          const pitWall = pal.theme === 'dark' ? '#1f1e1b' : '#dedad0';
          return (
            <group
              key={obs.id}
              position={[obs.x, 0, obs.z]}
              rotation={[0, -rotRad, 0]}
            >
              <mesh
                position={[0, -depth, 0]}
                rotation={[-Math.PI / 2, 0, 0]}
                receiveShadow
                onPointerDown={(e) => onObstaclePointerDown(e, obs.id)}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  setHoveredObsId(obs.id);
                }}
                onPointerOut={() => setHoveredObsId((cur) => (cur === obs.id ? null : cur))}
              >
                <planeGeometry args={[obs.length, obs.width]} />
                <meshStandardMaterial color={pitFloor} roughness={0.9} side={THREE.DoubleSide} />
              </mesh>

              <mesh position={[0, -depth / 2, -obs.width / 2]}>
                <boxGeometry args={[obs.length, depth, 0.25]} />
                <meshStandardMaterial color={pitWall} transparent opacity={0.82} />
              </mesh>
              <mesh position={[0, -depth / 2, obs.width / 2]}>
                <boxGeometry args={[obs.length, depth, 0.25]} />
                <meshStandardMaterial color={pitWall} transparent opacity={0.82} />
              </mesh>
              <mesh position={[-obs.length / 2, -depth / 2, 0]}>
                <boxGeometry args={[0.25, depth, obs.width]} />
                <meshStandardMaterial color={pitWall} transparent opacity={0.82} />
              </mesh>
              <mesh position={[obs.length / 2, -depth / 2, 0]}>
                <boxGeometry args={[0.25, depth, obs.width]} />
                <meshStandardMaterial color={pitWall} transparent opacity={0.82} />
              </mesh>

              <Line
                points={[
                  [-obs.length / 2, 0.06, -obs.width / 2],
                  [obs.length / 2, 0.06, -obs.width / 2],
                  [obs.length / 2, 0.06, obs.width / 2],
                  [-obs.length / 2, 0.06, obs.width / 2],
                  [-obs.length / 2, 0.06, -obs.width / 2],
                ]}
                color={isAlert ? pal.accent : pal.ink}
                lineWidth={2.2}
              />
              <Line
                points={[
                  [-obs.length / 2, -depth + 0.04, -obs.width / 2],
                  [obs.length / 2, -depth + 0.04, -obs.width / 2],
                  [obs.length / 2, -depth + 0.04, obs.width / 2],
                  [-obs.length / 2, -depth + 0.04, obs.width / 2],
                  [-obs.length / 2, -depth + 0.04, -obs.width / 2],
                ]}
                color={pal.mid}
                lineWidth={1.2}
                dashed
                dashSize={0.6}
                gapSize={0.4}
              />

              {!hideHtmlLabels && (isHovered || isSelected || isAlert || showLabels) && (
                <Html
                  position={[0, -depth + 0.4, 0]}
                  center
                  zIndexRange={[15, 0]}
                  style={{ pointerEvents: 'none' }}
                >
                  <span className="t3 solid">深坑 -{depth.toFixed(1)}m</span>
                </Html>
              )}
            </group>
          );
        }

        return null;
      })}

      {/* ==================== 2. SHORTEST SITE CLEARANCE VECTOR ==================== */}
      {worstHit && (
        <group>
          <Line
            points={[worstHit.onObstacleWorld, worstHit.onCraneWorld]}
            color={worstHit.effectiveClearance < 1.0 ? pal.accent : traceColor}
            lineWidth={worstHit.effectiveClearance < 1.0 ? 2.6 : 1.7}
            dashed
            dashSize={0.5}
            gapSize={0.35}
          />
          {!hideHtmlLabels && (worstHit.effectiveClearance < 1.0 || showLabels) && (
            <Html
              position={[
                (worstHit.onObstacleWorld[0] + worstHit.onCraneWorld[0]) / 2,
                (worstHit.onObstacleWorld[1] + worstHit.onCraneWorld[1]) / 2 + 0.4,
                (worstHit.onObstacleWorld[2] + worstHit.onCraneWorld[2]) / 2,
              ]}
              center
              zIndexRange={[15, 0]}
              style={{ pointerEvents: 'none' }}
            >
              <span className={worstHit.effectiveClearance < 1.0 ? 't3 hot' : 't3'}>
                工地 {worstHit.effectiveClearance.toFixed(2)}m
              </span>
            </Html>
          )}
        </group>
      )}

      {/* ==================== 3. PICK -> VIA -> SET 3D TRAJECTORY ==================== */}
      {showLiftPath && pathPointsWorld.length > 1 && (
        <group>
          <Line
            points={pathPointsWorld}
            color={pathAudit.hasDanger ? pal.accent : traceColor}
            lineWidth={2.0}
            dashed
            dashSize={0.7}
            gapSize={0.4}
          />

          {waypoints.map((wp, idx) => {
            const worldCenter = slewedLocalToWorld(
              [wp.radius, wp.elevation + inputs.loadHeight / 2, 0],
              wp.slewAngle
            );
            const worldPad = slewedLocalToWorld([wp.radius, wp.elevation + 0.04, 0], wp.slewAngle);
            const totalYawRad = (wp.slewAngle + wp.loadYaw) * DEG2RAD;
            const stepTag = `0${idx + 1}`;

            const nearActiveLoad =
              Math.abs(wp.radius - sim.clampedRadius) < 1.2 &&
              Math.abs(wp.slewAngle - inputs.slewAngle) < 6 &&
              Math.abs(wp.elevation - sim.loadBottomElevation) < 1.5;

            return (
              <group key={wp.id}>
                <group
                  position={wp.id === 'via' ? worldCenter : worldPad}
                  rotation={[0, -totalYawRad, 0]}
                >
                  {wp.id === 'via' ? (
                    <lineSegments>
                      <edgesGeometry
                        args={[
                          new THREE.BoxGeometry(
                            inputs.loadLength,
                            inputs.loadHeight,
                            inputs.loadWidth
                          ),
                        ]}
                      />
                      <lineBasicMaterial color={pal.mid} transparent opacity={0.6} />
                    </lineSegments>
                  ) : (
                    <mesh rotation={[-Math.PI / 2, 0, 0]}>
                      <planeGeometry args={[inputs.loadLength, inputs.loadWidth]} />
                      <meshBasicMaterial
                        color={wp.id === 'set' ? pal.accent : pal.ink}
                        transparent
                        opacity={wp.id === 'set' ? 0.35 : 0.14}
                        side={THREE.DoubleSide}
                      />
                    </mesh>
                  )}
                </group>

                {!hideHtmlLabels && showLabels && !nearActiveLoad && (
                  <Html
                    position={[
                      worldCenter[0],
                      worldCenter[1] + inputs.loadHeight * 0.65,
                      worldCenter[2],
                    ]}
                    center
                    zIndexRange={[15, 0]}
                    style={{ pointerEvents: 'none' }}
                  >
                    <span className={wp.id === 'set' ? 't3 hot' : 't3 solid'}>
                      {stepTag}
                    </span>
                  </Html>
                )}
              </group>
            );
          })}
        </group>
      )}

      {/* ==================== 4. OUTRIGGER / CRAWLER GROUND BEARING PADS ==================== */}
      {showGroundPressure &&
        sim.groundWind.outriggers.map((corner) => {
          const isHot = corner.utilizationPct >= 85;
          const padL = sim.crane.isLattice ? 2.4 : groundWindInputs.matLength;
          const padW = sim.crane.isLattice
            ? groundWindInputs.crawlerTrackWidth * 1.3
            : groundWindInputs.matWidth;

          return (
            <group key={corner.id} position={corner.worldPos}>
              <mesh position={[0, -0.03, 0]}>
                <boxGeometry args={[padL, 0.14, padW]} />
                <meshStandardMaterial
                  color={isHot ? pal.accent : pal.fill}
                  transparent
                  opacity={0.78}
                  roughness={0.6}
                />
              </mesh>
              <lineSegments position={[0, -0.03, 0]}>
                <edgesGeometry args={[new THREE.BoxGeometry(padL, 0.14, padW)]} />
                <lineBasicMaterial color={pal.ink} />
              </lineSegments>
              {!hideHtmlLabels && (showLabels || isHot) && viewMode !== 'side' && (
                <Html
                  position={[0, 0.55, 0]}
                  center
                  zIndexRange={[15, 0]}
                  style={{ pointerEvents: 'none' }}
                >
                  <span className={isHot ? 't3 hot' : 't3 dim'}>
                    {corner.pressureKpa.toFixed(0)}kPa
                  </span>
                </Html>
              )}
            </group>
          );
        })}
    </group>
  );
};
