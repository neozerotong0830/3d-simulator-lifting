import {
  CounterweightConfig,
  CraneModel,
  GroundWindInputs,
  GroundWindResult,
  JibConfig,
  LiftWaypoint,
  OutriggerCornerLoad,
  SiteCheckResult,
  SiteClearanceHit,
  SiteObstacle,
  SimulationInputs,
  Vec3,
} from '../types/crane';

const DEG2RAD = Math.PI / 180;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Converts crane slewed local coordinates (+X radial, +Y up, +Z right lateral)
 * to Three.js world coordinates (matches `<group rotation={[0, -slewRad, 0]}>`).
 */
export function slewedLocalToWorld(pt: Vec3, slewAngleDeg: number): Vec3 {
  const rad = slewAngleDeg * DEG2RAD;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [pt[0] * c - pt[2] * s, pt[1], pt[0] * s + pt[2] * c];
}

/**
 * Evaluates signed physical distance & closest surface point from a world point `wPt`
 * to a 3D `SiteObstacle` (`building`, `wall`, `powerline`, or `excavation`).
 */
function pointToObstacle3D(
  wPt: Vec3,
  obs: SiteObstacle
): { rawDist: number; effectiveClearance: number; onObstacleWorld: Vec3 } | null {
  const rot = obs.rotationDeg * DEG2RAD;
  const c = Math.cos(rot);
  const s = Math.sin(rot);

  // Transform world -> obstacle local frame (matches `<group position={[obs.x,0,obs.z]} rotation={[0,-rot,0]}>`)
  const dx = wPt[0] - obs.x;
  const dy = wPt[1];
  const dz = wPt[2] - obs.z;

  const lx = dx * c + dz * s;
  const lz = -dx * s + dz * c;

  const toObsWorld = (ox: number, oy: number, oz: number): Vec3 => [
    obs.x + ox * c - oz * s,
    oy,
    obs.z + ox * s + oz * c,
  ];

  const hx = obs.length / 2;
  const hz = obs.width / 2;

  if (obs.kind === 'building' || obs.kind === 'wall') {
    const cx = clamp(lx, -hx, hx);
    const cy = clamp(dy, 0, obs.height);
    const cz = clamp(lz, -hz, hz);

    const outX = Math.abs(lx - cx);
    const outY = Math.abs(dy - cy);
    const outZ = Math.abs(lz - cz);

    let rawDist: number;
    let surfX = cx;
    let surfY = cy;
    let surfZ = cz;

    if (outX === 0 && outY === 0 && outZ === 0) {
      // Strictly inside solid building/wall
      const penX = hx - Math.abs(lx);
      const penY = obs.height - dy;
      const penZ = hz - Math.abs(lz);
      const minPen = Math.min(penX, penY, penZ);
      rawDist = -minPen;
      if (minPen === penY) surfY = obs.height;
      else if (minPen === penX) surfX = Math.sign(lx || 1) * hx;
      else surfZ = Math.sign(lz || 1) * hz;
    } else {
      rawDist = Math.hypot(outX, outY, outZ);
    }

    return {
      rawDist,
      effectiveClearance: rawDist - obs.safetyBuffer,
      onObstacleWorld: toObsWorld(surfX, surfY, surfZ),
    };
  }

  if (obs.kind === 'powerline') {
    // Overhead line segment along local Z in [-hz, hz] at y = obs.height, x = 0, plus end pylons
    const cz = clamp(lz, -hz, hz);
    const wireDist = Math.hypot(lx, dy - obs.height, lz - cz) - 0.12;
    let bestDist = wireDist;
    let bestLocal: Vec3 = [0, obs.height, cz];

    // Check two end support poles at z = -hz and z = +hz, y in [0, obs.height]
    for (const pz of [-hz, hz]) {
      const py = clamp(dy, 0, obs.height);
      const poleDist = Math.hypot(lx, dy - py, lz - pz) - 0.25;
      if (poleDist < bestDist) {
        bestDist = poleDist;
        bestLocal = [0, py, pz];
      }
    }

    return {
      rawDist: bestDist,
      effectiveClearance: bestDist - obs.safetyBuffer,
      onObstacleWorld: toObsWorld(bestLocal[0], bestLocal[1], bestLocal[2]),
    };
  }

  if (obs.kind === 'excavation') {
    // Excavation pit: open air void for |lx| < hx, |lz| < hz, y in [-depth, 0].
    // Only relevant when test point is near or below ground level (y < 0.8m)!
    if (dy > 0.8) return null;
    const depth = Math.max(0.5, obs.height);

    const insidePlan = Math.abs(lx) <= hx && Math.abs(lz) <= hz;
    if (dy < -0.05 && !insidePlan) {
      // Point is underground OUTSIDE the excavated pit -> colliding with surrounding soil/retaining wall!
      const cx = clamp(lx, -hx, hx);
      const cz = clamp(lz, -hz, hz);
      const pen = Math.min(Math.hypot(lx - cx, lz - cz), Math.abs(dy));
      return {
        rawDist: -pen,
        effectiveClearance: -pen,
        onObstacleWorld: toObsWorld(cx, clamp(dy, -depth, 0), cz),
      };
    }

    if (insidePlan && dy < -depth) {
      // Penetrated below pit floor!
      const pen = -depth - dy;
      return {
        rawDist: -pen,
        effectiveClearance: -pen,
        onObstacleWorld: toObsWorld(lx, -depth, lz),
      };
    }

    if (insidePlan && dy <= 0.8) {
      // Inside pit shaft: check clearance to the 4 vertical retaining walls & pit floor
      const dPosX = hx - lx;
      const dNegX = hx + lx;
      const dPosZ = hz - lz;
      const dNegZ = hz + lz;
      const dFloor = dy - -depth;

      const minWall = Math.min(dPosX, dNegX, dPosZ, dNegZ);
      // Note: touching the pit floor smoothly on landing shouldn't flag wall collision unless wall is closer
      let wallPt: Vec3 = [hx, clamp(dy, -depth, 0), lz];
      if (minWall === dNegX) wallPt = [-hx, clamp(dy, -depth, 0), lz];
      else if (minWall === dPosZ) wallPt = [lx, clamp(dy, -depth, 0), hz];
      else if (minWall === dNegZ) wallPt = [lx, clamp(dy, -depth, 0), -hz];

      // Only compare floor if actually below floor, else report wall clearance
      if (dFloor < 0) {
        return {
          rawDist: dFloor,
          effectiveClearance: dFloor,
          onObstacleWorld: toObsWorld(lx, -depth, lz),
        };
      }
      return {
        rawDist: minWall,
        effectiveClearance: minWall - obs.safetyBuffer,
        onObstacleWorld: toObsWorld(wallPt[0], wallPt[1], wallPt[2]),
      };
    }
    return null;
  }

  return null;
}

/**
 * Evaluates full 3D anti-collision between all active SiteObstacles and:
 * - Main Boom 3D cross-section
 * - Fly/Fixed Jib 3D cross-section
 * - Counterweight Tail-Swing rear block
 * - Hoist wire rope & Hook
 * - 3D Load Cargo Box & Slings
 */
export function evaluateSiteCollisions(
  obstacles: SiteObstacle[],
  crane: CraneModel,
  inputs: SimulationInputs,
  geom: {
    clampedRadius: number;
    slewAngleDeg: number;
    pivotLocal: Vec3;
    mainTipLocal: Vec3;
    jibTipLocal: Vec3;
    sheaveLocal: Vec3;
    jibLength: number;
    hookElevation: number;
    loadBottomElevation: number;
  }
): SiteCheckResult {
  if (!obstacles || obstacles.length === 0) {
    return {
      hits: [],
      worstHit: null,
      minSiteClearance: null,
      isSiteCollision: false,
      isSiteCaution: false,
    };
  }

  // Build world-space test points labeled by crane/load component
  const worldSamples: { pt: Vec3; part: string }[] = [];
  const pushLocal = (lPt: Vec3, part: string) => {
    worldSamples.push({ pt: slewedLocalToWorld(lPt, geom.slewAngleDeg), part });
  };

  // 1. Counterweight & Tail-Swing Envelope (y from 1.2m to 3.6m, x back to -crane.tailSwing)
  const cwHalfZ = crane.maxCap >= 200 ? 1.85 : 1.5;
  for (const xFrac of [0.55, 0.8, 1.0]) {
    const xCw = -crane.tailSwing * xFrac;
    for (const yCw of [1.3, 2.5, 3.4]) {
      for (const zCw of [-cwHalfZ, 0, cwHalfZ]) {
        pushLocal([xCw, yCw, zCw], '車尾配重 (Tail Swing)');
      }
    }
  }

  // 2. Main Boom 3D Box Envelope
  const mainSteps = 12;
  const hwMain = crane.boomWidth / 2;
  const mdx = geom.mainTipLocal[0] - geom.pivotLocal[0];
  const mdy = geom.mainTipLocal[1] - geom.pivotLocal[1];
  const mLen = Math.hypot(mdx, mdy) || 1;
  const mnx = mdy / mLen;
  const mny = -mdx / mLen;

  for (let i = 1; i <= mainSteps; i++) {
    const t = i / mainSteps;
    const cx = geom.pivotLocal[0] + mdx * t;
    const cy = geom.pivotLocal[1] + mdy * t;
    for (const sn of [-1, 1]) {
      for (const sz of [-1, 1]) {
        pushLocal([cx + sn * hwMain * mnx, cy + sn * hwMain * mny, sz * hwMain], '主臂 (Main Boom)');
      }
    }
  }

  // 3. Fly / Fixed Jib 3D Box Envelope
  if (geom.jibLength > 0) {
    const jibSteps = 9;
    const hwJib = crane.jibWidth / 2;
    const jdx = geom.jibTipLocal[0] - geom.mainTipLocal[0];
    const jdy = geom.jibTipLocal[1] - geom.mainTipLocal[1];
    const jLen = Math.hypot(jdx, jdy) || 1;
    const jnx = jdy / jLen;
    const jny = -jdx / jLen;

    for (let i = 1; i <= jibSteps; i++) {
      const t = i / jibSteps;
      const cx = geom.mainTipLocal[0] + jdx * t;
      const cy = geom.mainTipLocal[1] + jdy * t;
      for (const sn of [-1, 1]) {
        for (const sz of [-1, 1]) {
          pushLocal([cx + sn * hwJib * jnx, cy + sn * hwJib * jny, sz * hwJib], '副臂 (Jib)');
        }
      }
    }
  }

  // 4. Hoist Wire Rope & Hook Block
  const ropeSteps = 6;
  for (let i = 1; i <= ropeSteps; i++) {
    const t = i / ropeSteps;
    const ry = geom.hookElevation + (geom.sheaveLocal[1] - geom.hookElevation) * t;
    pushLocal([geom.clampedRadius, ry, 0], '吊鉤鋼纜');
  }

  // 5. 3D Load Cargo Box (8 corners + 12 edge midpoints + face centers)
  const yaw = inputs.loadYaw * DEG2RAD;
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const lhx = inputs.loadLength / 2;
  const lhz = inputs.loadWidth / 2;
  const y0 = geom.loadBottomElevation;
  const y1 = y0 + inputs.loadHeight;
  const ym = (y0 + y1) / 2;

  for (const lx of [-lhx, 0, lhx]) {
    for (const lz of [-lhz, 0, lhz]) {
      for (const ly of [y0, ym, y1]) {
        if (lx === 0 && lz === 0 && ly === ym) continue;
        const rx = geom.clampedRadius + lx * cy - lz * sy;
        const rz = lx * sy + lz * cy;
        pushLocal([rx, ly, rz], '吊運貨物');
      }
    }
  }

  const hits: SiteClearanceHit[] = [];
  for (const obs of obstacles) {
    // Allow normal ground contact when load sits above ground, only ignore non-excavation floor
    let bestEffective = Infinity;
    let bestRaw = Infinity;
    let bestOnObs: Vec3 = [obs.x, 0, obs.z];
    let bestOnCrane: Vec3 = [0, 0, 0];
    let bestPart = '主臂';

    for (const sample of worldSamples) {
      // Skip tail-swing check against excavation pit opening
      if (obs.kind === 'excavation' && sample.part.includes('車尾')) continue;

      const res = pointToObstacle3D(sample.pt, obs);
      if (!res) continue;

      if (res.effectiveClearance < bestEffective) {
        bestEffective = res.effectiveClearance;
        bestRaw = res.rawDist;
        bestOnObs = res.onObstacleWorld;
        bestOnCrane = sample.pt;
        bestPart = sample.part;
      }
    }

    if (bestEffective < Infinity) {
      hits.push({
        obstacleId: obs.id,
        obstacleName: obs.name,
        obstacleKind: obs.kind,
        cranePartLabel: bestPart,
        rawDistance: Math.round(bestRaw * 100) / 100,
        effectiveClearance: Math.round(bestEffective * 100) / 100,
        onObstacleWorld: bestOnObs,
        onCraneWorld: bestOnCrane,
      });
    }
  }

  hits.sort((a, b) => a.effectiveClearance - b.effectiveClearance);
  const worstHit = hits[0] ?? null;
  const minSiteClearance = worstHit ? worstHit.effectiveClearance : null;

  return {
    hits,
    worstHit,
    minSiteClearance,
    isSiteCollision: minSiteClearance !== null && minSiteClearance < 0,
    isSiteCaution: minSiteClearance !== null && minSiteClearance >= 0 && minSiteClearance < 1.0,
  };
}

function getBeaufortLabel(v: number): string {
  if (v < 3.4) return '微風 (≤ 2級)';
  if (v < 8.0) return '和風/清風 (3–4級・正常作業)';
  if (v < 10.8) return '強勁陣風 (5級・注意風擺)';
  if (v < 13.9) return '強風 (6級 / 香港3號風球級)';
  return '烈風以上 (≥ 7級・嚴禁吊運)';
}

/**
 * Evaluates 4-Outrigger Corner Reactions / Crawler Ground Bearing Pressure (kPa) & Wind Sail Load.
 */
export function evaluateGroundAndWind(
  crane: CraneModel,
  cw: CounterweightConfig,
  jib: JibConfig,
  mainBoomLength: number,
  radius: number,
  slewAngleDeg: number,
  grossLoadTonnes: number,
  rawSwl: number,
  inputs: SimulationInputs,
  gw: GroundWindInputs
): GroundWindResult {
  const isCrawler = crane.isCrawler ?? crane.isLattice;
  // 1. Realistic Crane Operating Self-Weight Breakdown (tonnes)
  const baseMachineWeight = isCrawler
    ? Math.round(crane.maxCap * 0.56 + 10)
    : Math.round(crane.maxCap * 0.42 + 13);
  const boomMass = Math.round((mainBoomLength * (crane.isLattice ? 0.22 : 0.28) + jib.length * 0.11) * 10) / 10;
  const craneSelfWeightTonnes = Math.round((baseMachineWeight + cw.weight + boomMass) * 10) / 10;
  const totalSystemWeightTonnes = Math.round((craneSelfWeightTonnes + grossLoadTonnes) * 10) / 10;

  // 2. Wind Sail Area & Dynamic Force (EN 13000)
  const projectedSide = Math.max(inputs.loadLength, inputs.loadWidth);
  const windAreaM2 = Math.round(projectedSide * inputs.loadHeight * 1.05 * 10) / 10;
  const qWindPa = 0.613 * gw.windSpeedMs * gw.windSpeedMs; // dynamic wind pressure N/m²
  const cd = 1.2;
  const windForceKn = Math.round(((qWindPa * cd * windAreaM2) / 1000) * 100) / 100;

  // Wind overturning effect increases overturning moment & slightly derates effective SWL above 7 m/s
  const windRatioPct = Math.round((gw.windSpeedMs / Math.max(1, gw.maxAllowedWindMs)) * 1000) / 10;
  const isWindExceeded = gw.windSpeedMs > gw.maxAllowedWindMs;
  const isWindCaution = !isWindExceeded && windRatioPct >= 75;

  const windMomentKnM = windForceKn * Math.max(4, inputs.loadElevation + inputs.loadHeight / 2);
  const windSideRadiusPenaltyM =
    grossLoadTonnes > 0.1 ? Math.round((windMomentKnM / (grossLoadTonnes * 9.81)) * 100) / 100 : 0;

  let windDerateFactor = 1.0;
  if (gw.windSpeedMs > 7.0) {
    // Progressive wind derating between 7 m/s and maxAllowedWindMs (up to ~15% reduction for large sail areas)
    const sailFactor = clamp(windAreaM2 / 18, 0.4, 1.8);
    const excessRatio = (gw.windSpeedMs - 7.0) / Math.max(2.5, gw.maxAllowedWindMs - 5.0);
    windDerateFactor = clamp(1 - 0.09 * excessRatio * sailFactor, 0.65, 1.0);
  }
  const windDeratedSwl = rawSwl > 0 ? Math.round(rawSwl * windDerateFactor * 10) / 10 : 0;

  // 3. Overturning Moment Vector in Chassis World Frame
  const slewRad = slewAngleDeg * DEG2RAD;
  const boomCgRadius = crane.pivotOffsetX + mainBoomLength * 0.44;
  const cwCgRadius = crane.tailSwing * 0.78;
  const netSlewedMomentTm =
    grossLoadTonnes * (radius + windSideRadiusPenaltyM * 0.4) +
    boomMass * boomCgRadius -
    cw.weight * cwCgRadius;

  const mx = netSlewedMomentTm * Math.cos(slewRad); // +X forward moment
  const mz = netSlewedMomentTm * Math.sin(slewRad); // +Z right-side moment

  // 4. Outrigger Reactions or Crawler Corner Bearing Pressures
  const allowKpa = Math.max(25, gw.allowableBearingKpa);
  let spanX: number;
  let spanZ: number;
  let matAreaM2: number;

  if (!isCrawler) {
    const carrierLen = crane.maxCap >= 200 ? 13.5 : crane.maxCap >= 100 ? 11.4 : 9.6;
    spanX = carrierLen * 0.62; // matches outrigger jack X positions (-0.34 to +0.28)
    spanZ = crane.maxCap >= 200 ? 8.4 : crane.maxCap >= 100 ? 7.2 : 6.3;
    matAreaM2 = Math.max(0.25, Math.round(gw.matLength * gw.matWidth * 100) / 100);
  } else {
    const trackLen = Math.max(5.5, crane.tailSwing * 1.45);
    const trackGauge = Math.max(3.6, crane.boomWidth * 2.8);
    spanX = trackLen * 0.78;
    spanZ = trackGauge;
    // Effective bearing area per half-track quadrant
    const shoeW = Math.max(0.5, gw.crawlerTrackWidth);
    matAreaM2 = Math.round(((trackLen * 0.85 * shoeW) / 2) * 100) / 100;
  }

  const cornerDefs: { id: 'FL' | 'FR' | 'RL' | 'RR'; label: string; sx: number; sz: number; xPos: number }[] = !isCrawler
    ? (() => {
        const carrierLen = crane.maxCap >= 200 ? 13.5 : crane.maxCap >= 100 ? 11.4 : 9.6;
        return [
          { id: 'FL', label: '右前支腿 (FR)', sx: 1, sz: 1, xPos: carrierLen * 0.28 },
          { id: 'FR', label: '左前支腿 (FL)', sx: 1, sz: -1, xPos: carrierLen * 0.28 },
          { id: 'RL', label: '右後支腿 (RR)', sx: -1, sz: 1, xPos: -carrierLen * 0.34 },
          { id: 'RR', label: '左後支腿 (RL)', sx: -1, sz: -1, xPos: -carrierLen * 0.34 },
        ];
      })()
    : [
        { id: 'FL', label: '右履帶前端', sx: 1, sz: 1, xPos: spanX / 2 },
        { id: 'FR', label: '左履帶前端', sx: 1, sz: -1, xPos: spanX / 2 },
        { id: 'RL', label: '右履帶後端', sx: -1, sz: 1, xPos: -spanX / 2 },
        { id: 'RR', label: '左履帶後端', sx: -1, sz: -1, xPos: -spanX / 2 },
      ];

  // Raw elastic corner distribution
  const rawReactions = cornerDefs.map((c) => {
    const r =
      totalSystemWeightTonnes / 4 +
      (mx * c.sx) / (2 * Math.max(2, spanX)) +
      (mz * c.sz) / (2 * Math.max(2, spanZ));
    return Math.max(0, r);
  });

  // Normalize sum back to totalSystemWeightTonnes in case an opposite corner lifted to 0
  const rawSum = rawReactions.reduce((acc, v) => acc + v, 0) || 1;
  const normScale = totalSystemWeightTonnes / rawSum;

  const outriggers: OutriggerCornerLoad[] = cornerDefs.map((c, idx) => {
    const reactionTonnes = Math.round(rawReactions[idx] * normScale * 10) / 10;
    const reactionKn = Math.round(reactionTonnes * 9.81 * 10) / 10;
    // Crawler toe peaking factor 1.22 for trapezoidal distribution
    const peakFactor = isCrawler ? 1.22 : 1.0;
    const pressureKpa = Math.round(((reactionKn * peakFactor) / matAreaM2) * 10) / 10;
    const utilizationPct = Math.round((pressureKpa / allowKpa) * 1000) / 10;
    return {
      id: c.id,
      label: c.label,
      worldPos: [c.xPos, 0.12, (c.sz * spanZ) / 2],
      reactionTonnes,
      reactionKn,
      pressureKpa,
      utilizationPct,
    };
  });

  const maxCornerTonnes = Math.max(...outriggers.map((o) => o.reactionTonnes));
  const maxBearingKpa = Math.max(...outriggers.map((o) => o.pressureKpa));
  const bearingUtilizationPct = Math.round((maxBearingKpa / allowKpa) * 1000) / 10;
  const recommendedMatSideM =
    Math.ceil(Math.sqrt((maxCornerTonnes * 9.81) / allowKpa) * 20) / 20;

  return {
    craneSelfWeightTonnes,
    totalSystemWeightTonnes,
    matAreaM2,
    outriggers,
    maxCornerTonnes,
    maxBearingKpa,
    bearingUtilizationPct,
    recommendedMatSideM,
    isGroundOverload: maxBearingKpa > allowKpa,
    isGroundCaution: maxBearingKpa <= allowKpa && bearingUtilizationPct >= 85,
    windAreaM2,
    windForceKn,
    windSideRadiusPenaltyM,
    windDeratedSwl,
    windRatioPct,
    isWindExceeded,
    isWindCaution,
    beaufortLabel: getBeaufortLabel(gw.windSpeedMs),
  };
}

/**
 * Realistic 3-stage crane operator trajectory interpolation (Pick -> Hoist to Via -> Slew/Luff -> Lower to Set)
 * for progress in [0, 1].
 */
export function interpolateLiftSequence(
  waypoints: LiftWaypoint[],
  progress: number,
  fallbackBoomLength?: number
): { radius: number; slewAngle: number; elevation: number; loadYaw: number; boomLength?: number } {
  const pick = waypoints.find((w) => w.id === 'pick') ?? waypoints[0];
  const via = waypoints.find((w) => w.id === 'via') ?? waypoints[1] ?? pick;
  const set = waypoints.find((w) => w.id === 'set') ?? waypoints[2] ?? via;

  const p = clamp(progress, 0, 1);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const smooth = (t: number) => t * t * (3 - 2 * t);

  const hasBoomTrack =
    pick.boomLength !== undefined ||
    via.boomLength !== undefined ||
    set.boomLength !== undefined;
  const baseB = fallbackBoomLength ?? pick.boomLength ?? via.boomLength ?? set.boomLength ?? 0;
  const pickB = pick.boomLength ?? baseB;
  const viaB = via.boomLength ?? baseB;
  const setB = set.boomLength ?? baseB;

  const safeCruiseH = Math.max(via.elevation, pick.elevation + 2, set.elevation + 2);

  if (p <= 0.25) {
    // Stage 1: Vertical Hoist from Pick up to safe cruise elevation
    const t = smooth(p / 0.25);
    return {
      radius: Math.round(lerp(pick.radius, pick.radius * 0.85 + via.radius * 0.15, t) * 10) / 10,
      slewAngle: Math.round(lerp(pick.slewAngle, pick.slewAngle, t) * 10) / 10,
      elevation: Math.round(lerp(pick.elevation, safeCruiseH, t) * 10) / 10,
      loadYaw: Math.round(lerp(pick.loadYaw, via.loadYaw, t * 0.3)),
      boomLength: hasBoomTrack
        ? Math.round(lerp(pickB, pickB * 0.85 + viaB * 0.15, t) * 10) / 10
        : undefined,
    };
  }

  if (p <= 0.78) {
    // Stage 2: Slew, Luff & Telescope across Via waypoint to Set overhead position
    const u = (p - 0.25) / 0.53;
    if (u <= 0.5) {
      const t = smooth(u / 0.5);
      return {
        radius: Math.round(lerp(pick.radius * 0.85 + via.radius * 0.15, via.radius, t) * 10) / 10,
        slewAngle: Math.round(lerp(pick.slewAngle, via.slewAngle, t) * 10) / 10,
        elevation: Math.round(lerp(safeCruiseH, via.elevation, t) * 10) / 10,
        loadYaw: Math.round(lerp(pick.loadYaw, via.loadYaw, 0.3 + 0.7 * t)),
        boomLength: hasBoomTrack
          ? Math.round(lerp(pickB * 0.85 + viaB * 0.15, viaB, t) * 10) / 10
          : undefined,
      };
    } else {
      const t = smooth((u - 0.5) / 0.5);
      const preSetH = Math.max(via.elevation, set.elevation + 2.5);
      return {
        radius: Math.round(lerp(via.radius, set.radius, t) * 10) / 10,
        slewAngle: Math.round(lerp(via.slewAngle, set.slewAngle, t) * 10) / 10,
        elevation: Math.round(lerp(via.elevation, preSetH, t) * 10) / 10,
        loadYaw: Math.round(lerp(via.loadYaw, set.loadYaw, t)),
        boomLength: hasBoomTrack ? Math.round(lerp(viaB, setB, t) * 10) / 10 : undefined,
      };
    }
  }

  // Stage 3: Vertical lowering onto Set landing zone
  const t = smooth((p - 0.78) / 0.22);
  const preSetH = Math.max(via.elevation, set.elevation + 2.5);
  return {
    radius: set.radius,
    slewAngle: set.slewAngle,
    elevation: Math.round(lerp(preSetH, set.elevation, t) * 10) / 10,
    loadYaw: set.loadYaw,
    boomLength: hasBoomTrack ? Math.round(setB * 10) / 10 : undefined,
  };
}
