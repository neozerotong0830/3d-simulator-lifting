export interface JibConfig {
  length: number;
  name: string;
  offsets: number[];
  weights: number;
  maxMainBoom?: number;
}

export interface CounterweightConfig {
  weight: number;
  name: string;
  factor: number;
  chartKey?: string;
}

export interface HookConfig {
  id: string;
  name: string;
  capacity: number;
  weight: number;
  height: number;
}

export type ExactCharts = Record<string, Record<string, Record<string, number>>>;
export type FixedJibCharts = Record<string, Record<string, Record<string, number>>>;
/** Keyed by [jibOffsetDeg][mainBoomLength][jibLength][radius] */
export type ExactFixedJibCharts = Record<
  string,
  Record<string, Record<string, Record<string, number>>>
>;

export interface CraneModel {
  id: string;
  name: string;
  brand: string;
  type: string;
  isLattice: boolean;
  isCrawler?: boolean;
  maxCap: number;
  pivotOffsetX: number;
  pivotHeightY: number;
  boomWidth: number;
  jibWidth: number;
  headOffset: number;
  tailSwing: number;
  minAngle: number;
  maxAngle: number;
  mainBooms: number[];
  jibs: JibConfig[];
  counterweights: CounterweightConfig[];
  hooks: HookConfig[];
  exactCharts?: ExactCharts;
  fixedJibCharts?: FixedJibCharts;
  exactFixedJibCharts?: ExactFixedJibCharts;
  baseMoment?: number;
  isCustom?: boolean;
}

export type CraneDatabase = Record<string, CraneModel>;

export type BeamType = 'none' | 'spreader' | 'lifting_beam';
export type SlingInputMode = 'length' | 'angle';
export type CameraViewMode = '3d' | 'side' | 'plan';

export type Vec3 = [number, number, number];

// ==================== PHASE 2: 3D SITE OBSTACLES ====================
export type ObstacleKind = 'building' | 'wall' | 'powerline' | 'excavation';

export interface SiteObstacle {
  id: string;
  kind: ObstacleKind;
  name: string;
  x: number; // world X center (m)
  z: number; // world Z center (m)
  length: number; // local X dimension (m)
  width: number; // local Z dimension (m)
  height: number; // height above ground for building/wall/powerline, or depth (>0) for excavation (m)
  rotationDeg: number; // yaw around world Y (deg)
  safetyBuffer: number; // statutory exclusion buffer (e.g. 3.0m for powerline, 0m for solid structure)
}

export interface SiteClearanceHit {
  obstacleId: string;
  obstacleName: string;
  obstacleKind: ObstacleKind;
  cranePartLabel: string; // e.g. '主臂', '副臂', '車尾配重 (Tail Swing)', '吊運貨物', '吊索/鋼纜'
  rawDistance: number; // physical surface-to-surface distance (m)
  effectiveClearance: number; // distance minus safetyBuffer (<0 means violation/collision)
  onObstacleWorld: Vec3;
  onCraneWorld: Vec3;
}

export interface SiteCheckResult {
  hits: SiteClearanceHit[];
  worstHit: SiteClearanceHit | null;
  minSiteClearance: number | null;
  isSiteCollision: boolean;
  isSiteCaution: boolean;
}

// ==================== PHASE 2: LIFT PATH SEQUENCE ====================
export interface LiftWaypoint {
  id: 'pick' | 'via' | 'set';
  label: string;
  radius: number;
  slewAngle: number;
  elevation: number;
  loadYaw: number;
  boomLength?: number;
}

export interface PathAuditSample {
  progress: number; // 0..1
  radius: number;
  slewAngle: number;
  elevation: number;
  loadYaw: number;
  boomLength?: number;
  utilizationPct: number;
  boomClearance: number;
  siteClearance: number | null;
  verdictLevel: VerdictLevel;
  verdictCode: string;
}

export interface PathAuditSummary {
  samples: PathAuditSample[];
  isAllSafe: boolean;
  hasDanger: boolean;
  peakUtilizationPct: number;
  peakUtilProgress: number;
  minBoomClearance: number;
  minSiteClearance: number | null;
  worstProgress: number;
  worstReason: string;
}

// ==================== PHASE 2: GROUND BEARING & WIND ====================
export interface GroundWindInputs {
  allowableBearingKpa: number; // allowable soil bearing pressure (kPa)
  matLength: number; // outrigger mat length (m)
  matWidth: number; // outrigger mat width (m)
  crawlerTrackWidth: number; // single track shoe width (m) for crawler cranes
  windSpeedMs: number; // 3-sec gust wind speed at boom tip (m/s)
  maxAllowedWindMs: number; // crane rated wind limit (default 9.8 or 13.8 m/s)
  projectTitle: string;
  siteLocation: string;
  preparedBy: string;
}

export interface OutriggerCornerLoad {
  id: 'FL' | 'FR' | 'RL' | 'RR';
  label: string;
  worldPos: Vec3;
  reactionTonnes: number;
  reactionKn: number;
  pressureKpa: number;
  utilizationPct: number;
}

export interface GroundWindResult {
  craneSelfWeightTonnes: number;
  totalSystemWeightTonnes: number;
  matAreaM2: number;
  outriggers: OutriggerCornerLoad[]; // 4 corners for wheeled crane, or 4 crawler track corners for crawler
  maxCornerTonnes: number;
  maxBearingKpa: number;
  bearingUtilizationPct: number;
  recommendedMatSideM: number;
  isGroundOverload: boolean;
  isGroundCaution: boolean;

  // Wind calculations
  windAreaM2: number;
  windForceKn: number;
  windSideRadiusPenaltyM: number;
  windDeratedSwl: number;
  windRatioPct: number;
  isWindExceeded: boolean;
  isWindCaution: boolean;
  beaufortLabel: string;
}

export interface SimulationInputs {
  craneId: string;
  mainBoomLength: number;
  cwIndex: number;
  jibIndex: number;
  jibOffset: number;
  hookId: string;
  workingRadius: number;
  slewAngle: number; // -180 to 180 degrees
  loadElevation: number; // bottom of load relative to ground (m, supports negative for deep pits!)
  loadYaw: number; // 0 to 180 degrees relative to boom plane
  loadLength: number;
  loadWidth: number;
  loadHeight: number;
  loadWeight: number;
  slingMode: SlingInputMode;
  slingLegs: 1 | 2 | 3 | 4;
  beamType: BeamType;
  slingLength: number;
  slingAngle: number;
  lugInset: number;
  riggingWeight: number;
  singleLegWll: number | null;
}

export interface ClearancePair {
  distance: number;
  onBoomLocal: Vec3;
  onTargetLocal: Vec3;
  targetPartLabel: string;
}

export type VerdictLevel = 'SAFE' | 'CAUTION' | 'DANGER';

export interface LoadChartRow {
  radius: number;
  mainAngleDeg: number;
  tipHeight: number;
  swl: number;
  tare: number;
  net: number;
  margin: number;
  canLift: boolean;
}

export interface SimulationResult {
  crane: CraneModel;
  cw: CounterweightConfig;
  jib: JibConfig;
  jibOffsetDeg: number;
  hook: HookConfig;

  // Radius & angles
  minRadius: number;
  maxRadius: number;
  clampedRadius: number;
  slewAngleDeg: number;
  mainBoomAngleDeg: number;
  jibAngleDeg: number;

  // Key 3D coordinates in crane slewed local frame (+X radial, +Y up, +Z right lateral)
  pivotLocal: Vec3;
  mainTipLocal: Vec3;
  jibTipLocal: Vec3;
  sheaveLocal: Vec3;
  hookTipLocal: Vec3;
  mainTipHeight: number;
  sheaveHeight: number;

  // Hoist & elevations
  loadBottomElevation: number;
  loadTopElevation: number;
  beamElevation: number;
  hookElevation: number;
  maxLoadElevation: number;
  hoistRopeLength: number;
  isTwoBlock: boolean;

  // Rigging geometry & forces
  radialSpan: number;
  lateralSpan: number;
  controllingSpan: number;
  computedSlingLength: number;
  computedApexAngleDeg: number;
  riggingVerticalHeight: number;
  lowerVerticalSlingLength: number;
  effectiveLegs: number;
  enModeFactor: number;
  singleLegTension: number;
  groupWllLimit: number | null;
  isSlingImpossible: boolean;
  isSlingAngleCaution: boolean;
  isSlingAngleViolation: boolean;
  isSlingOverload: boolean;

  // 3D Dual Anti-collision (Boom/Jib vs Load)
  mainBoomClearance: ClearancePair;
  jibClearance: ClearancePair | null;
  minClearance: number;
  closestMember: 'main' | 'jib';
  isCollision: boolean;
  isTightClearance: boolean;

  // Phase 2: 3D Site Obstacle Clearance & Ground/Wind
  siteCheck: SiteCheckResult;
  groundWind: GroundWindResult;

  // Load chart & LMI
  rawSwl: number;
  swl: number; // wind-derated effective SWL when wind > 0
  tareWeight: number;
  grossLoad: number;
  netCapacity: number;
  netMargin: number;
  utilizationPct: number;
  isHookOverload: boolean;
  isCraneOverload: boolean;

  // Verdict
  verdictLevel: VerdictLevel;
  verdictCode: string;
  verdictSubTag: string;
  verdictDetail: string;
}

export interface ProjectSaveFile {
  version: '2.0';
  savedAt: string;
  inputs: SimulationInputs;
  obstacles: SiteObstacle[];
  waypoints: LiftWaypoint[];
  groundWind: GroundWindInputs;
}
