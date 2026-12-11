import {
  ClearancePair,
  CounterweightConfig,
  CraneModel,
  GroundWindInputs,
  HookConfig,
  JibConfig,
  LiftWaypoint,
  LoadChartRow,
  PathAuditSample,
  PathAuditSummary,
  SiteObstacle,
  SimulationInputs,
  SimulationResult,
  Vec3,
  VerdictLevel,
} from '../types/crane';
import { DEFAULT_GROUND_WIND } from '../data/sitePresets';
import {
  evaluateGroundAndWind,
  evaluateSiteCollisions,
  interpolateLiftSequence,
} from './siteAndGroundEngine';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function solveBoomGeometry(
  crane: CraneModel,
  mainBoomLength: number,
  jibLength: number,
  jibOffsetDeg: number,
  targetRadius?: number
) {
  const x0 = crane.pivotOffsetX;
  const y0 = crane.pivotHeightY;
  const alpha = jibLength > 0 ? jibOffsetDeg * DEG2RAD : 0;
  const A = mainBoomLength + jibLength * Math.cos(alpha);
  const B = jibLength * Math.sin(alpha);
  const lEff = Math.hypot(A, B);
  const phi = Math.atan2(B, A);

  const thetaMin = crane.minAngle * DEG2RAD;
  const thetaMax = crane.maxAngle * DEG2RAD;

  const rAtMinAngle = x0 + lEff * Math.cos(thetaMin - phi);
  const rAtMaxAngle = x0 + lEff * Math.cos(thetaMax - phi);
  const rAtPeak = phi >= thetaMin && phi <= thetaMax ? x0 + lEff : -Infinity;

  const rawMinR = Math.min(rAtMinAngle, rAtMaxAngle);
  const rawMaxR = Math.max(rAtMinAngle, rAtMaxAngle, rAtPeak);

  const minRadius = Math.max(1.8, Math.ceil(rawMinR * 2) / 2);
  const maxRadius = Math.max(minRadius, Math.floor(rawMaxR * 2) / 2);

  const r = targetRadius !== undefined ? clamp(targetRadius, minRadius, maxRadius) : minRadius;
  const cosVal = clamp((r - x0) / Math.max(0.01, lEff), -1, 1);
  let theta = phi + Math.acos(cosVal);
  theta = clamp(theta, thetaMin, thetaMax);

  const mainBoomAngleDeg = theta * RAD2DEG;
  const jibAngleDeg = jibLength > 0 ? mainBoomAngleDeg - jibOffsetDeg : mainBoomAngleDeg;
  const jibRad = jibAngleDeg * DEG2RAD;

  const pivotLocal: Vec3 = [x0, y0, 0];
  const mainTipLocal: Vec3 = [
    x0 + mainBoomLength * Math.cos(theta),
    y0 + mainBoomLength * Math.sin(theta),
    0,
  ];
  const jibTipLocal: Vec3 =
    jibLength > 0
      ? [
          mainTipLocal[0] + jibLength * Math.cos(jibRad),
          mainTipLocal[1] + jibLength * Math.sin(jibRad),
          0,
        ]
      : [...mainTipLocal];

  const actualRadius = jibTipLocal[0];
  const sheaveHeight = Math.max(2, jibTipLocal[1] - crane.headOffset);
  const sheaveLocal: Vec3 = [actualRadius, sheaveHeight, 0];

  return {
    minRadius,
    maxRadius,
    clampedRadius: Math.round(r * 10) / 10,
    mainBoomAngleDeg,
    jibAngleDeg,
    pivotLocal,
    mainTipLocal,
    jibTipLocal,
    sheaveLocal,
    mainTipHeight: mainTipLocal[1],
    sheaveHeight,
  };
}

function interpolateTable(table: Record<string, number>, radius: number): number | null {
  const entries = Object.entries(table)
    .map(([rStr, cap]) => ({ r: parseFloat(rStr), cap: Number(cap) }))
    .filter((e) => !Number.isNaN(e.r) && !Number.isNaN(e.cap) && e.cap > 0)
    .sort((a, b) => a.r - b.r);

  if (entries.length === 0) return null;

  if (radius < entries[0].r - 1.5) {
    return 0;
  }

  if (radius <= entries[0].r) {
    return entries[0].cap;
  }

  const last = entries[entries.length - 1];
  if (radius > last.r) {
    if (radius <= last.r + 1.5) {
      return Math.max(0.5, last.cap * (last.r / radius));
    }
    return 0;
  }

  for (let i = 0; i < entries.length - 1; i++) {
    const a = entries[i];
    const b = entries[i + 1];
    if (radius >= a.r && radius <= b.r) {
      if (Math.abs(b.r - a.r) < 1e-6) return a.cap;
      const t = (radius - a.r) / (b.r - a.r);
      return a.cap + t * (b.cap - a.cap);
    }
  }
  return 0;
}

export function evaluateSwl(
  crane: CraneModel,
  mainBoomLength: number,
  cw: CounterweightConfig,
  jib: JibConfig,
  jibOffsetDeg: number,
  radius: number
): number {
  const geom = solveBoomGeometry(crane, mainBoomLength, jib.length, jibOffsetDeg, radius);
  if (radius < geom.minRadius - 0.6 || radius > geom.maxRadius + 0.6) {
    return 0;
  }

  if (jib.maxMainBoom && mainBoomLength > jib.maxMainBoom) {
    return 0;
  }

  if (jib.length > 0 && crane.exactFixedJibCharts) {
    const offsetMap =
      crane.exactFixedJibCharts[String(jibOffsetDeg)] ??
      Object.values(crane.exactFixedJibCharts)[0];
    if (offsetMap) {
      const exactBoomMap = offsetMap[String(mainBoomLength)];
      const exactJibTable = exactBoomMap?.[String(jib.length)];
      if (exactJibTable) {
        const val = interpolateTable(exactJibTable, radius);
        if (val !== null && val > 0) {
          return Math.round(Math.min(crane.maxCap, val * cw.factor) * 10) / 10;
        }
        return 0;
      }

      // Interpolate between nearest tabulated main boom lengths that have this jib length
      const boomEntries = Object.entries(offsetMap)
        .filter(([, jMap]) => Boolean(jMap[String(jib.length)]))
        .map(([bStr, jMap]) => ({ boom: parseFloat(bStr), table: jMap[String(jib.length)] }))
        .filter((e) => !Number.isNaN(e.boom))
        .sort((a, b) => a.boom - b.boom);

      if (boomEntries.length > 0) {
        const lower = [...boomEntries].reverse().find((e) => e.boom <= mainBoomLength);
        const upper = boomEntries.find((e) => e.boom >= mainBoomLength);
        if (lower && upper) {
          const vLow = interpolateTable(lower.table, radius);
          const vUp = interpolateTable(upper.table, radius);
          if (vLow !== null && vUp !== null && vLow > 0 && vUp > 0) {
            const t =
              Math.abs(upper.boom - lower.boom) < 1e-6
                ? 0
                : (mainBoomLength - lower.boom) / (upper.boom - lower.boom);
            const val = (vLow + t * (vUp - vLow)) * cw.factor;
            return Math.round(Math.min(crane.maxCap, Math.max(0, val)) * 10) / 10;
          }
          return 0;
        }
      }
      return 0;
    }
  }

  if (jib.length > 0 && crane.fixedJibCharts) {
    const jibMap = crane.fixedJibCharts[String(jib.length)];
    const offsetTable =
      jibMap?.[String(jibOffsetDeg)] ?? (jibMap ? Object.values(jibMap)[0] : undefined);
    if (offsetTable) {
      const baseVal = interpolateTable(offsetTable, radius);
      if (baseVal !== null && baseVal > 0) {
        const boomDerate = 1 - Math.max(0, mainBoomLength - 23) * 0.0058;
        const val = baseVal * clamp(boomDerate, 0.72, 1.0) * cw.factor;
        return Math.round(Math.min(crane.maxCap, Math.max(0, val)) * 10) / 10;
      }
      return 0;
    }
  }

  if (jib.length === 0 && crane.exactCharts) {
    const cwKey = cw.chartKey ?? String(cw.weight);
    const cwGroup = crane.exactCharts[cwKey];
    if (cwGroup) {
      const exactCwTable = cwGroup[String(mainBoomLength)];
      if (exactCwTable) {
        const val = interpolateTable(exactCwTable, radius);
        return val !== null && val > 0 ? Math.round(Math.min(crane.maxCap, val) * 10) / 10 : 0;
      }
      // If boom length lies between two tabulated booms for this CW (e.g. HS 895 HD 23m/31.7m/40.4m),
      // interpolate between the adjacent boom columns; if outside [min, max], it is not permitted for this CW.
      const boomEntries = Object.entries(cwGroup)
        .map(([bStr, table]) => ({ boom: parseFloat(bStr), table }))
        .filter((e) => !Number.isNaN(e.boom))
        .sort((a, b) => a.boom - b.boom);
      const lower = [...boomEntries].reverse().find((e) => e.boom <= mainBoomLength);
      const upper = boomEntries.find((e) => e.boom >= mainBoomLength);
      if (lower && upper) {
        const vLow = interpolateTable(lower.table, radius);
        const vUp = interpolateTable(upper.table, radius);
        if (!crane.isLattice) {
          // Telescopic cranes (EN 13000 / KATO manual): intermediate boom length uses next-longer boom chart (conservative)
          if (vUp !== null && vUp > 0) {
            const val = vLow !== null && vLow > 0 ? Math.min(vLow, vUp) : vUp;
            return Math.round(Math.min(crane.maxCap, Math.max(0, val)) * 10) / 10;
          }
          return 0;
        }
        if (vLow !== null && vUp !== null && vLow > 0 && vUp > 0) {
          const t =
            Math.abs(upper.boom - lower.boom) < 1e-6
              ? 0
              : (mainBoomLength - lower.boom) / (upper.boom - lower.boom);
          const val = vLow + t * (vUp - vLow);
          return Math.round(Math.min(crane.maxCap, Math.max(0, val)) * 10) / 10;
        }
      }
      return 0;
    }
    const refCwKey = Object.keys(crane.exactCharts)[0];
    const refBoomTable = refCwKey
      ? crane.exactCharts[refCwKey]?.[String(mainBoomLength)]
      : undefined;
    if (refBoomTable) {
      const val = interpolateTable(refBoomTable, radius);
      return val !== null && val > 0
        ? Math.round(Math.min(crane.maxCap, val * cw.factor) * 10) / 10
        : 0;
    }
  }

  const baseMoment = crane.baseMoment ?? crane.maxCap * 3.4;
  const minBoom = Math.min(...crane.mainBooms);
  const maxBoom = Math.max(...crane.mainBooms);

  const boomWeightDeduction = mainBoomLength * (0.052 + 0.011 * cw.factor) + jib.length * 0.095;
  const stabilityCap = (baseMoment * cw.factor) / Math.max(2.6, radius) - boomWeightDeduction;

  let structuralCap = crane.maxCap;
  if (jib.length > 0) {
    const jibRatio = clamp(1 - jib.length / (maxBoom * 0.95), 0.35, 0.85);
    const offsetPenalty = 1 - jibOffsetDeg * 0.0085;
    structuralCap = crane.maxCap * 0.28 * jibRatio * offsetPenalty;
  } else if (maxBoom > minBoom) {
    const extRatio = (mainBoomLength - minBoom) / (maxBoom * 1.66);
    structuralCap = crane.maxCap * clamp(1 - extRatio, 0.18, 1.0);
  }

  const rawSwl = Math.min(crane.maxCap, stabilityCap, structuralCap);
  if (rawSwl < 0.5) return 0;
  return Math.round(rawSwl * 10) / 10;
}

function computeBoomClearance3D(
  p0: Vec3,
  p1: Vec3,
  sectionWidth: number,
  candidates: { pt: Vec3; label: string }[]
): ClearancePair {
  const dx = p1[0] - p0[0];
  const dy = p1[1] - p0[1];
  const len = Math.hypot(dx, dy);
  const ux = len > 1e-6 ? dx / len : 0;
  const uy = len > 1e-6 ? dy / len : 1;
  const nx = uy;
  const ny = -ux;
  const halfW = sectionWidth / 2;

  let bestDist = Infinity;
  let bestOnBoom: Vec3 = [...p0];
  let bestOnTarget: Vec3 = candidates[0]?.pt ?? [0, 0, 0];
  let bestLabel = candidates[0]?.label ?? '貨物外框';

  for (const cand of candidates) {
    const [px, py, pz] = cand.pt;
    const rx = px - p0[0];
    const ry = py - p0[1];

    const s = rx * ux + ry * uy;
    const n = rx * nx + ry * ny;
    const z = pz;

    const cs = clamp(s, 0, len);
    const cn = clamp(n, -halfW, halfW);
    const cz = clamp(z, -halfW, halfW);

    const onBoom: Vec3 = [p0[0] + cs * ux + cn * nx, p0[1] + cs * uy + cn * ny, cz];

    const outS = Math.abs(s - cs);
    const outN = Math.abs(n - cn);
    const outZ = Math.abs(z - cz);

    let signedDist: number;
    if (outS === 0 && outN === 0 && outZ === 0) {
      const penS = Math.min(s, len - s);
      const penN = halfW - Math.abs(n);
      const penZ = halfW - Math.abs(z);
      signedDist = -Math.min(penS, penN, penZ);
      onBoom[0] = p0[0] + cs * ux + halfW * Math.sign(n || 1) * nx;
      onBoom[1] = p0[1] + cs * uy + halfW * Math.sign(n || 1) * ny;
    } else {
      signedDist = Math.hypot(outS, outN, outZ);
    }

    if (signedDist < bestDist) {
      bestDist = signedDist;
      bestOnBoom = onBoom;
      bestOnTarget = [px, py, pz];
      bestLabel = cand.label;
    }
  }

  return {
    distance: Math.round(bestDist * 100) / 100,
    onBoomLocal: bestOnBoom,
    onTargetLocal: bestOnTarget,
    targetPartLabel: bestLabel,
  };
}

function buildCollisionCandidates3D(
  radius: number,
  loadBottomY: number,
  loadL: number,
  loadW: number,
  loadH: number,
  loadYawDeg: number,
  beamElevation: number,
  hasBeam: boolean,
  beamSpanL: number,
  hookBottomY: number,
  hookHeight: number,
  sheaveHeight: number
): { pt: Vec3; label: string }[] {
  const candidates: { pt: Vec3; label: string }[] = [];
  const yaw = loadYawDeg * DEG2RAD;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);

  const hx = loadL / 2;
  const hz = loadW / 2;
  const y0 = loadBottomY;
  const y1 = loadBottomY + loadH;

  const toLocal = (lx: number, y: number, lz: number): Vec3 => [
    radius + lx * cosY - lz * sinY,
    y,
    lx * sinY + lz * cosY,
  ];

  const corners: { lx: number; y: number; lz: number }[] = [
    { lx: -hx, y: y1, lz: -hz },
    { lx: -hx, y: y1, lz: hz },
    { lx: hx, y: y1, lz: -hz },
    { lx: hx, y: y1, lz: hz },
    { lx: -hx, y: y0, lz: -hz },
    { lx: -hx, y: y0, lz: hz },
    { lx: hx, y: y0, lz: -hz },
    { lx: hx, y: y0, lz: hz },
  ];

  for (const c of corners) {
    const pt = toLocal(c.lx, c.y, c.lz);
    const isInner = pt[0] <= radius;
    const isTop = c.y === y1;
    const label = isTop
      ? isInner
        ? '貨物左上內角'
        : '貨物右上外角'
      : isInner
        ? '貨物左下內角'
        : '貨物右下外角';
    candidates.push({ pt, label });
  }

  const edgePairs: [[number, number, number], [number, number, number], string][] = [
    [[-hx, y1, -hz], [-hx, y1, hz], '貨物頂部內側邊緣'],
    [[hx, y1, -hz], [hx, y1, hz], '貨物頂部外側邊緣'],
    [[-hx, y1, -hz], [hx, y1, -hz], '貨物頂部側邊'],
    [[-hx, y1, hz], [hx, y1, hz], '貨物頂部側邊'],
    [[-hx, y0, -hz], [-hx, y1, -hz], '貨物垂直稜邊'],
    [[-hx, y0, hz], [-hx, y1, hz], '貨物垂直稜邊'],
    [[hx, y0, -hz], [hx, y1, -hz], '貨物垂直稜邊'],
    [[hx, y0, hz], [hx, y1, hz], '貨物垂直稜邊'],
    [[-hx, y0, -hz], [-hx, y0, hz], '貨物底部邊緣'],
    [[-hx, y0, -hz], [hx, y0, -hz], '貨物底部邊緣'],
    [[-hx, y0, hz], [hx, y0, hz], '貨物底部邊緣'],
  ];

  const steps = 6;
  for (const [a, b, label] of edgePairs) {
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const lx = a[0] + (b[0] - a[0]) * t;
      const ly = a[1] + (b[1] - a[1]) * t;
      const lz = a[2] + (b[2] - a[2]) * t;
      candidates.push({ pt: toLocal(lx, ly, lz), label });
    }
  }

  if (hasBeam) {
    const bhx = beamSpanL / 2;
    for (let i = 0; i <= 4; i++) {
      const t = -bhx + (2 * bhx * i) / 4;
      candidates.push({ pt: toLocal(t, beamElevation, 0), label: '吊樑 (Spreader / Beam)' });
    }
  }

  if (hookBottomY + hookHeight < sheaveHeight - 1.2) {
    candidates.push({ pt: [radius - 0.22, hookBottomY, 0], label: '吊索頂點 / 吊鈎' });
  }

  return candidates;
}

/**
 * Master simulation engine computing Phase 1 + Phase 2 (3D Site Obstacles, Outrigger Ground Bearing, Wind).
 */
export function runSimulation(
  crane: CraneModel,
  inputs: SimulationInputs,
  obstacles: SiteObstacle[] = [],
  groundWindInputs: GroundWindInputs = DEFAULT_GROUND_WIND
): SimulationResult {
  const minBoom = Math.min(...crane.mainBooms);
  const maxBoom = Math.max(...crane.mainBooms);
  const validMainBoom = !crane.isLattice
    ? Math.round(clamp(inputs.mainBoomLength, minBoom, maxBoom) * 10) / 10
    : crane.mainBooms.includes(inputs.mainBoomLength)
      ? inputs.mainBoomLength
      : crane.mainBooms[0];

  const cw: CounterweightConfig =
    crane.counterweights[clamp(inputs.cwIndex, 0, crane.counterweights.length - 1)] ??
    crane.counterweights[0];

  let jib: JibConfig =
    crane.jibs[clamp(inputs.jibIndex, 0, crane.jibs.length - 1)] ?? crane.jibs[0];
  if (jib.maxMainBoom && validMainBoom > jib.maxMainBoom) {
    jib = crane.jibs[0];
  }

  const jibOffsetDeg = jib.offsets.includes(inputs.jibOffset)
    ? inputs.jibOffset
    : jib.offsets[0] ?? 0;

  const hook: HookConfig = crane.hooks.find((h) => h.id === inputs.hookId) ?? crane.hooks[0];

  // 1. Boom & Jib 3D Kinematics
  const geom = solveBoomGeometry(
    crane,
    validMainBoom,
    jib.length,
    jibOffsetDeg,
    inputs.workingRadius
  );

  // 2. Rigging & EN 13414 / HK CoP Calculations
  const radialSpan = Math.max(0.1, inputs.loadLength - 2 * inputs.lugInset);
  const lateralSpan = Math.max(0.1, inputs.loadWidth - 2 * inputs.lugInset);

  let controllingSpan = 0;
  if (inputs.slingLegs === 1 || inputs.beamType === 'lifting_beam') {
    controllingSpan = 0;
  } else if (inputs.beamType === 'spreader') {
    controllingSpan = inputs.slingLegs === 4 ? Math.hypot(radialSpan, lateralSpan) : radialSpan;
  } else if (inputs.slingLegs === 4) {
    controllingSpan = Math.hypot(radialSpan, lateralSpan);
  } else if (inputs.slingLegs === 3) {
    controllingSpan = Math.max(radialSpan, lateralSpan);
  } else {
    controllingSpan = radialSpan;
  }

  const halfSpan = controllingSpan / 2;
  let computedSlingLength = Math.max(0.5, inputs.slingLength);
  let computedApexAngleDeg = 0;
  let upperVerticalHeight = computedSlingLength;
  let isSlingImpossible = false;

  if (inputs.slingLegs === 1 || inputs.beamType === 'lifting_beam') {
    computedApexAngleDeg = 0;
    computedSlingLength = Math.max(0.5, inputs.slingLength);
    upperVerticalHeight = 0.45;
  } else if (inputs.slingMode === 'angle') {
    computedApexAngleDeg = clamp(inputs.slingAngle, 10, 150);
    const halfRad = (computedApexAngleDeg / 2) * DEG2RAD;
    computedSlingLength = halfSpan / Math.max(0.08, Math.sin(halfRad));
    upperVerticalHeight = halfSpan / Math.max(0.08, Math.tan(halfRad));
  } else {
    if (computedSlingLength <= halfSpan + 0.05) {
      isSlingImpossible = true;
      const safeLen = halfSpan + 0.08;
      const halfRad = Math.asin(clamp(halfSpan / safeLen, 0, 0.998));
      computedApexAngleDeg = 2 * halfRad * RAD2DEG;
      upperVerticalHeight = Math.sqrt(Math.max(0.04, safeLen * safeLen - halfSpan * halfSpan));
    } else {
      const halfRad = Math.asin(clamp(halfSpan / computedSlingLength, 0, 0.999));
      computedApexAngleDeg = 2 * halfRad * RAD2DEG;
      upperVerticalHeight = Math.sqrt(
        Math.max(0.04, computedSlingLength * computedSlingLength - halfSpan * halfSpan)
      );
    }
  }

  let lowerVerticalSlingLength = 0;
  let riggingVerticalHeight = 0;
  if (inputs.beamType === 'spreader') {
    lowerVerticalSlingLength = Math.max(1.0, Math.min(2.2, inputs.loadHeight * 0.45 + 0.6));
    riggingVerticalHeight = upperVerticalHeight + 0.25 + lowerVerticalSlingLength;
  } else if (inputs.beamType === 'lifting_beam') {
    lowerVerticalSlingLength = Math.max(0.8, inputs.slingLength * 0.55);
    riggingVerticalHeight = upperVerticalHeight + 0.35 + lowerVerticalSlingLength;
  } else {
    riggingVerticalHeight = inputs.slingLegs === 1 ? computedSlingLength : upperVerticalHeight;
  }

  const effectiveLegs = inputs.slingLegs === 4 ? 2 : inputs.slingLegs;
  const enModeFactor =
    inputs.slingLegs === 1
      ? 1.0
      : computedApexAngleDeg <= 90
        ? inputs.slingLegs === 3
          ? 2.1
          : 1.4
        : inputs.slingLegs === 3
          ? 1.5
          : 1.0;

  const cosHalf = Math.cos((computedApexAngleDeg / 2) * DEG2RAD);
  const singleLegTension = inputs.loadWeight / Math.max(0.1, effectiveLegs * cosHalf);

  const groupWllLimit =
    inputs.singleLegWll && inputs.singleLegWll > 0
      ? inputs.singleLegWll * enModeFactor
      : null;

  const isSlingAngleCaution = computedApexAngleDeg > 60 && computedApexAngleDeg <= 120;
  const isSlingAngleViolation = computedApexAngleDeg > 120 || isSlingImpossible;
  const isSlingOverload =
    inputs.singleLegWll !== null &&
    inputs.singleLegWll > 0 &&
    (singleLegTension > inputs.singleLegWll ||
      (groupWllLimit !== null && inputs.loadWeight > groupWllLimit));

  // 3. Elevations & Deep Pit Negative Elevation Support (-25m to sheave limit)
  const maxLoadElevation = Math.max(
    0,
    Math.floor(
      (geom.sheaveHeight - hook.height - riggingVerticalHeight - inputs.loadHeight - 0.4) * 2
    ) / 2
  );
  const loadBottomElevation = clamp(inputs.loadElevation, -25, 95);
  const loadTopElevation = loadBottomElevation + inputs.loadHeight;
  const beamElevation = loadTopElevation + lowerVerticalSlingLength;
  const hookElevation = loadTopElevation + riggingVerticalHeight;
  const hoistRopeLength = Math.max(0.3, geom.sheaveHeight - (hookElevation + hook.height));
  const isTwoBlock = hookElevation + hook.height >= geom.sheaveHeight - 0.25;
  const hookTipLocal: Vec3 = [geom.clampedRadius, hookElevation, 0];

  // 4. 3D Dual Boom/Jib Self Anti-Collision
  const candidates = buildCollisionCandidates3D(
    geom.clampedRadius,
    loadBottomElevation,
    inputs.loadLength,
    inputs.loadWidth,
    inputs.loadHeight,
    inputs.loadYaw,
    beamElevation,
    inputs.beamType !== 'none',
    radialSpan,
    hookElevation,
    hook.height,
    geom.sheaveHeight
  );

  const mainBoomClearance = computeBoomClearance3D(
    geom.pivotLocal,
    geom.mainTipLocal,
    crane.boomWidth,
    candidates
  );

  const jibClearance =
    jib.length > 0
      ? computeBoomClearance3D(geom.mainTipLocal, geom.jibTipLocal, crane.jibWidth, candidates)
      : null;

  const closestMember: 'main' | 'jib' =
    jibClearance !== null && jibClearance.distance < mainBoomClearance.distance ? 'jib' : 'main';
  const minClearance =
    closestMember === 'jib' && jibClearance ? jibClearance.distance : mainBoomClearance.distance;
  const isCollision = minClearance < 0;
  const isTightClearance = !isCollision && minClearance < 1.0;

  // 5. Phase 2: 3D Site Obstacle & Tail-Swing Anti-Collision
  const siteCheck = evaluateSiteCollisions(obstacles, crane, inputs, {
    clampedRadius: geom.clampedRadius,
    slewAngleDeg: inputs.slewAngle,
    pivotLocal: geom.pivotLocal,
    mainTipLocal: geom.mainTipLocal,
    jibTipLocal: geom.jibTipLocal,
    sheaveLocal: geom.sheaveLocal,
    jibLength: jib.length,
    hookElevation,
    loadBottomElevation,
  });

  // 6. Load Chart, Wind Derating & Ground Bearing Pressure
  const rawSwl = evaluateSwl(crane, validMainBoom, cw, jib, jibOffsetDeg, geom.clampedRadius);
  const tareWeight = Math.round((hook.weight + inputs.riggingWeight) * 100) / 100;
  const grossLoad = Math.round((inputs.loadWeight + tareWeight) * 100) / 100;

  const groundWind = evaluateGroundAndWind(
    crane,
    cw,
    jib,
    validMainBoom,
    geom.clampedRadius,
    inputs.slewAngle,
    grossLoad,
    rawSwl,
    inputs,
    groundWindInputs
  );

  const swl = groundWind.windDeratedSwl;
  const netCapacity = Math.round(Math.max(0, swl - tareWeight) * 100) / 100;
  const netMargin = Math.round((netCapacity - inputs.loadWeight) * 100) / 100;
  const utilizationPct = swl > 0 ? Math.round((grossLoad / swl) * 1000) / 10 : 999.9;

  const isHookOverload = inputs.loadWeight + inputs.riggingWeight > hook.capacity;
  const isCraneOverload = swl <= 0 || grossLoad > swl;

  // 7. Comprehensive Engineering Safety Verdict (Phase 1 + Phase 2)
  let verdictLevel: VerdictLevel = 'SAFE';
  let verdictCode = 'SAFE TO LIFT';
  let verdictSubTag = '安全工作範圍・准許吊運';
  let verdictDetail = `負載率 ${utilizationPct.toFixed(1)}%，地壓 ${groundWind.maxBearingKpa.toFixed(0)}/${groundWindInputs.allowableBearingKpa} kPa，主臂淨空 ${mainBoomClearance.distance.toFixed(2)}m${
    siteCheck.worstHit
      ? `，工地最小淨距 ${siteCheck.worstHit.effectiveClearance.toFixed(2)}m (${siteCheck.worstHit.obstacleName})`
      : ''
  }。`;

  if (isCollision) {
    const hitPair = closestMember === 'jib' && jibClearance ? jibClearance : mainBoomClearance;
    const memberName = closestMember === 'jib' ? '副臂 (Fly/Fixed Jib)' : '主臂 (Main Boom)';
    verdictLevel = 'DANGER';
    verdictCode = 'BOOM / JIB COLLISION';
    verdictSubTag = `碰撞警告：${hitPair.targetPartLabel} 撞擊 ${memberName}！`;
    verdictDetail = `計入 3D 截面厚度（主臂 ${crane.boomWidth}m${
      jib.length > 0 ? ` / 副臂 ${crane.jibWidth}m` : ''
    }）後，${hitPair.targetPartLabel}與${memberName}發生空間干涉 (${minClearance.toFixed(2)}m)。`;
  } else if (siteCheck.isSiteCollision && siteCheck.worstHit) {
    const wh = siteCheck.worstHit;
    const isPline = wh.obstacleKind === 'powerline';
    verdictLevel = 'DANGER';
    verdictCode = isPline ? 'POWERLINE BREACH' : 'SITE COLLISION';
    verdictSubTag = isPline
      ? `高壓電線危險區侵入：${wh.cranePartLabel} 進入 ${wh.obstacleName} 法定禁區！`
      : `工地碰撞警告：${wh.cranePartLabel} 撞擊 ${wh.obstacleName}！`;
    verdictDetail = isPline
      ? `${wh.cranePartLabel}距離架空電線僅 ${wh.rawDistance.toFixed(2)}m，違反法定安全淨距（侵入禁區 ${Math.abs(wh.effectiveClearance).toFixed(2)}m）。`
      : `在迴轉角 ${inputs.slewAngle}°、半徑 ${geom.clampedRadius}m 下，${wh.cranePartLabel}與「${wh.obstacleName}」發生干涉 (${wh.effectiveClearance.toFixed(2)}m)。`;
  } else if (isTwoBlock) {
    verdictLevel = 'DANGER';
    verdictCode = 'TWO-BLOCK (撞頂)';
    verdictSubTag = '吊鈎組超出有效滑輪高度・禁止起升';
    verdictDetail = `吊鈎頂高 ${(hookElevation + hook.height).toFixed(1)}m 已觸及臂頭滑輪高度 ${geom.sheaveHeight.toFixed(1)}m，請降低吊升高度或縮短吊索。`;
  } else if (groundWind.isWindExceeded) {
    verdictLevel = 'DANGER';
    verdictCode = 'WIND LIMIT EXCEEDED';
    verdictSubTag = `現場陣風 ${groundWindInputs.windSpeedMs} m/s 超出吊運上限 (${groundWindInputs.maxAllowedWindMs} m/s)`;
    verdictDetail = `目前風力屬「${groundWind.beaufortLabel}」，貨物迎風面積 ${groundWind.windAreaM2}m² 產生側風力 ${groundWind.windForceKn} kN，應立即暫停吊運作業。`;
  } else if (isSlingAngleViolation) {
    verdictLevel = 'DANGER';
    verdictCode = 'SLING ANGLE';
    verdictSubTag = isSlingImpossible ? '吊索長度短於跨距一半・幾何不可行' : '對角夾角大於 120°・不可用';
    verdictDetail = isSlingImpossible
      ? `3D 吊點跨距 ${controllingSpan.toFixed(2)}m，吊索長度至少須大於 ${(halfSpan + 0.2).toFixed(2)}m 或改用吊樑。`
      : `目前 3D 對角夾角 ${computedApexAngleDeg.toFixed(1)}°。依 EN 13414 規範，對角夾角大於 120° 嚴禁吊運。`;
  } else if (isCraneOverload) {
    verdictLevel = 'DANGER';
    verdictCode = 'OVERLOAD';
    verdictSubTag = '吊重能力不足・不可起吊';
    verdictDetail =
      swl <= 0
        ? `工作半徑 ${geom.clampedRadius}m 超出此主/副臂配置的額定負載表範圍。`
        : `在半徑 ${geom.clampedRadius}m 下可用淨吊重僅 ${netCapacity.toFixed(2)}t（總吊重 ${grossLoad.toFixed(2)}t > 風載修正後 SWL ${swl.toFixed(1)}t），無法吊起 ${inputs.loadWeight.toFixed(1)}t 貨物。`;
  } else if (groundWind.isGroundOverload) {
    verdictLevel = 'DANGER';
    verdictCode = 'GROUND BEARING FAIL';
    verdictSubTag = '支腿/履帶最大接地比壓超出地基承載力！';
    verdictDetail = `最大接地比壓達 ${groundWind.maxBearingKpa.toFixed(0)} kPa（單點最大反力 ${groundWind.maxCornerTonnes.toFixed(1)}t），超過許容地壓 ${groundWindInputs.allowableBearingKpa} kPa！建議加大墊板至 ≥ ${groundWind.recommendedMatSideM.toFixed(2)}m × ${groundWind.recommendedMatSideM.toFixed(2)}m。`;
  } else if (isHookOverload) {
    verdictLevel = 'DANGER';
    verdictCode = 'HOOK OVERLOAD';
    verdictSubTag = '超過所選吊鈎額定上限';
    verdictDetail = `貨物及索具重 ${(inputs.loadWeight + inputs.riggingWeight).toFixed(2)}t 超過目前吊鈎（${hook.name}）上限 ${hook.capacity}t。`;
  } else if (isSlingOverload) {
    verdictLevel = 'DANGER';
    verdictCode = 'SLING OVERLOAD';
    verdictSubTag = '吊索單腿張力超過 WLL 安全負荷';
    verdictDetail = `單腿拉力達 ${singleLegTension.toFixed(2)}t，超過所設單腿 WLL (${inputs.singleLegWll?.toFixed(2)}t)。`;
  } else if (
    isTightClearance ||
    siteCheck.isSiteCaution ||
    isSlingAngleCaution ||
    utilizationPct >= 85 ||
    groundWind.isGroundCaution ||
    groundWind.isWindCaution
  ) {
    verdictLevel = 'CAUTION';
    verdictCode = 'CAUTION';
    verdictSubTag = '臨界操作區・請小心慢車並安排訊號員';
    const reasons: string[] = [];
    if (isTightClearance) {
      reasons.push(`離${closestMember === 'jib' ? '副臂' : '主臂'}淨空僅 ${minClearance.toFixed(2)}m (<1.0m)`);
    }
    if (siteCheck.isSiteCaution && siteCheck.worstHit) {
      reasons.push(
        `${siteCheck.worstHit.cranePartLabel}離「${siteCheck.worstHit.obstacleName}」淨距僅 ${siteCheck.worstHit.effectiveClearance.toFixed(2)}m (<1.0m)`
      );
    }
    if (isSlingAngleCaution) {
      reasons.push(`3D 吊索對角 ${computedApexAngleDeg.toFixed(1)}° (>香港建議 60°)`);
    }
    if (utilizationPct >= 85) {
      reasons.push(`LMI 負載率達 ${utilizationPct.toFixed(1)}% (≥85%)`);
    }
    if (groundWind.isGroundCaution) {
      reasons.push(`地基比壓達許容值 ${groundWind.bearingUtilizationPct.toFixed(0)}%`);
    }
    if (groundWind.isWindCaution) {
      reasons.push(`現場風速達上限 ${groundWind.windRatioPct.toFixed(0)}%`);
    }
    verdictDetail = `${reasons.join('；')}。`;
  }

  return {
    crane,
    cw,
    jib,
    jibOffsetDeg,
    hook,
    minRadius: geom.minRadius,
    maxRadius: geom.maxRadius,
    clampedRadius: geom.clampedRadius,
    slewAngleDeg: inputs.slewAngle,
    mainBoomAngleDeg: geom.mainBoomAngleDeg,
    jibAngleDeg: geom.jibAngleDeg,
    pivotLocal: geom.pivotLocal,
    mainTipLocal: geom.mainTipLocal,
    jibTipLocal: geom.jibTipLocal,
    sheaveLocal: geom.sheaveLocal,
    hookTipLocal,
    mainTipHeight: geom.mainTipHeight,
    sheaveHeight: geom.sheaveHeight,
    loadBottomElevation,
    loadTopElevation,
    beamElevation,
    hookElevation,
    maxLoadElevation,
    hoistRopeLength,
    isTwoBlock,
    radialSpan,
    lateralSpan,
    controllingSpan,
    computedSlingLength,
    computedApexAngleDeg,
    riggingVerticalHeight,
    lowerVerticalSlingLength,
    effectiveLegs,
    enModeFactor,
    singleLegTension,
    groupWllLimit,
    isSlingImpossible,
    isSlingAngleCaution,
    isSlingAngleViolation,
    isSlingOverload,
    mainBoomClearance,
    jibClearance,
    minClearance,
    closestMember,
    isCollision,
    isTightClearance,
    siteCheck,
    groundWind,
    rawSwl,
    swl,
    tareWeight,
    grossLoad,
    netCapacity,
    netMargin,
    utilizationPct,
    isHookOverload,
    isCraneOverload,
    verdictLevel,
    verdictCode,
    verdictSubTag,
    verdictDetail,
  };
}

/**
 * Full-Path Pick -> Via -> Set Sweep Safety Audit across 45 trajectory checkpoints.
 */
export function auditLiftSequence(
  crane: CraneModel,
  baseInputs: SimulationInputs,
  waypoints: LiftWaypoint[],
  obstacles: SiteObstacle[],
  groundWindInputs: GroundWindInputs
): PathAuditSummary {
  const steps = 40;
  const samples: PathAuditSample[] = [];
  let peakUtilizationPct = 0;
  let peakUtilProgress = 0;
  let minBoomClearance = Infinity;
  let minSiteClearance: number | null = null;
  let hasDanger = false;
  let isAllSafe = true;
  let worstProgress = 0;
  let worstReason = '全路徑通過檢核';
  let worstScore = -Infinity;

  for (let i = 0; i <= steps; i++) {
    const progress = i / steps;
    const pose = interpolateLiftSequence(waypoints, progress, baseInputs.mainBoomLength);
    const stepInputs: SimulationInputs = {
      ...baseInputs,
      workingRadius: pose.radius,
      slewAngle: pose.slewAngle,
      loadElevation: pose.elevation,
      loadYaw: pose.loadYaw,
      ...(!crane.isLattice && pose.boomLength !== undefined
        ? { mainBoomLength: pose.boomLength }
        : {}),
    };
    const res = runSimulation(crane, stepInputs, obstacles, groundWindInputs);

    if (res.utilizationPct > peakUtilizationPct) {
      peakUtilizationPct = res.utilizationPct;
      peakUtilProgress = progress;
    }
    if (res.minClearance < minBoomClearance) {
      minBoomClearance = res.minClearance;
    }
    if (res.siteCheck.minSiteClearance !== null) {
      if (minSiteClearance === null || res.siteCheck.minSiteClearance < minSiteClearance) {
        minSiteClearance = res.siteCheck.minSiteClearance;
      }
    }

    if (res.verdictLevel === 'DANGER') {
      hasDanger = true;
      isAllSafe = false;
    } else if (res.verdictLevel === 'CAUTION') {
      isAllSafe = false;
    }

    // Score risk severity to identify exact worst frame along the trajectory
    const sitePenalty =
      res.siteCheck.minSiteClearance !== null ? Math.max(0, 5 - res.siteCheck.minSiteClearance) * 25 : 0;
    const boomPenalty = Math.max(0, 3 - res.minClearance) * 20;
    const dangerBoost = res.verdictLevel === 'DANGER' ? 1000 : res.verdictLevel === 'CAUTION' ? 150 : 0;
    const score = dangerBoost + res.utilizationPct + sitePenalty + boomPenalty;

    if (score > worstScore) {
      worstScore = score;
      worstProgress = progress;
      worstReason = `${res.verdictCode}: ${res.verdictSubTag}`;
    }

    samples.push({
      progress,
      radius: res.clampedRadius,
      slewAngle: pose.slewAngle,
      elevation: pose.elevation,
      loadYaw: pose.loadYaw,
      utilizationPct: res.utilizationPct,
      boomClearance: res.minClearance,
      siteClearance: res.siteCheck.minSiteClearance,
      verdictLevel: res.verdictLevel,
      verdictCode: res.verdictCode,
    });
  }

  return {
    samples,
    isAllSafe,
    hasDanger,
    peakUtilizationPct,
    peakUtilProgress,
    minBoomClearance,
    minSiteClearance,
    worstProgress,
    worstReason,
  };
}

export function buildLoadChartRows(
  crane: CraneModel,
  mainBoomLength: number,
  cw: CounterweightConfig,
  jib: JibConfig,
  jibOffsetDeg: number,
  tareWeight: number,
  loadWeight: number
): LoadChartRow[] {
  const geomBounds = solveBoomGeometry(crane, mainBoomLength, jib.length, jibOffsetDeg);
  const radiiSet = new Set<number>();

  if (jib.length > 0 && crane.fixedJibCharts?.[String(jib.length)]?.[String(jibOffsetDeg)]) {
    Object.keys(crane.fixedJibCharts[String(jib.length)][String(jibOffsetDeg)]).forEach((r) =>
      radiiSet.add(parseFloat(r))
    );
  } else if (jib.length === 0 && crane.exactCharts) {
    const refCw = crane.exactCharts[String(cw.weight)] ?? Object.values(crane.exactCharts)[0];
    const table = refCw?.[String(mainBoomLength)];
    if (table) {
      Object.keys(table).forEach((r) => radiiSet.add(parseFloat(r)));
    }
  }

  if (radiiSet.size === 0) {
    const start = Math.ceil(geomBounds.minRadius);
    const end = Math.floor(geomBounds.maxRadius);
    for (let r = start; r <= end; r += r < 20 ? 2 : 4) {
      radiiSet.add(r);
    }
    if (end >= start) radiiSet.add(end);
  }

  const sortedRadii = Array.from(radiiSet)
    .filter((r) => r >= geomBounds.minRadius - 0.5 && r <= geomBounds.maxRadius + 0.5)
    .sort((a, b) => a - b);

  const rows: LoadChartRow[] = [];
  for (const r of sortedRadii) {
    const swl = evaluateSwl(crane, mainBoomLength, cw, jib, jibOffsetDeg, r);
    if (swl <= 0) continue;
    const g = solveBoomGeometry(crane, mainBoomLength, jib.length, jibOffsetDeg, r);
    const net = Math.round((swl - tareWeight) * 100) / 100;
    const margin = Math.round((net - loadWeight) * 100) / 100;
    rows.push({
      radius: r,
      mainAngleDeg: g.mainBoomAngleDeg,
      tipHeight: g.sheaveHeight,
      swl,
      tare: tareWeight,
      net,
      margin,
      canLift: net >= loadWeight,
    });
  }
  return rows;
}

export function getMatrixRadii(crane: CraneModel, jib: JibConfig, jibOffsetDeg: number): number[] {
  const radiiSet = new Set<number>();
  if (jib.length > 0 && crane.fixedJibCharts?.[String(jib.length)]?.[String(jibOffsetDeg)]) {
    Object.keys(crane.fixedJibCharts[String(jib.length)][String(jibOffsetDeg)]).forEach((r) =>
      radiiSet.add(parseFloat(r))
    );
  } else if (jib.length === 0 && crane.exactCharts) {
    const refCw = Object.values(crane.exactCharts)[0];
    if (refCw) {
      Object.values(refCw).forEach((tbl) =>
        Object.keys(tbl).forEach((r) => radiiSet.add(parseFloat(r)))
      );
    }
  }

  if (radiiSet.size === 0) {
    const maxB = Math.max(...crane.mainBooms);
    const maxReach = Math.floor(maxB + jib.length);
    for (let r = 4; r <= maxReach; r += r < 24 ? 2 : 4) {
      radiiSet.add(r);
    }
  }
  return Array.from(radiiSet).sort((a, b) => a - b);
}
