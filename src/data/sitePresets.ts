import { GroundWindInputs, LiftWaypoint, SiteObstacle } from '../types/crane';

export interface SitePreset {
  id: string;
  name: string;
  description: string;
  obstacles: SiteObstacle[];
  waypoints: LiftWaypoint[];
}

export const DEFAULT_GROUND_WIND: GroundWindInputs = {
  allowableBearingKpa: 200, // 壓實路基 / 瀝青地面 200 kPa (~20.4 t/m²)
  matLength: 2.0,
  matWidth: 2.0,
  crawlerTrackWidth: 0.9,
  windSpeedMs: 6.5,
  maxAllowedWindMs: 9.8,
  projectTitle: '香港工地重型設備吊運工程 (Lifting Plan)',
  siteLocation: 'Zone B 結構施工區',
  preparedBy: 'Appointed Person (Lifting Engineer)',
};

export const SOIL_PRESETS: { label: string; kpa: number }[] = [
  { label: '軟弱回填土 / 未壓實泥地 (75 kPa)', kpa: 75 },
  { label: '一般壓實砂礫土 (150 kPa)', kpa: 150 },
  { label: '標準瀝青路面 / 碎石路基 (200 kPa)', kpa: 200 },
  { label: '加厚混凝土路面 / 結構板 (300 kPa)', kpa: 300 },
  { label: '堅硬風化岩層 / 樁帽平台 (500 kPa)', kpa: 500 },
];

export const SITE_PRESETS: SitePreset[] = [
  {
    id: 'over_wall',
    name: '越牆及既有大樓吊運 (Over-Wall & Building)',
    description: '模擬街外馬路起吊，越過地盤圍牆與 15m 高既有建築物落位，並檢核車尾配重迴轉淨空',
    obstacles: [
      {
        id: 'obs_wall_front',
        kind: 'wall',
        name: '工地邊界圍牆 (3.5m)',
        x: 10.5,
        z: 0,
        length: 0.8,
        width: 30,
        height: 3.5,
        rotationDeg: 0,
        safetyBuffer: 0,
      },
      {
        id: 'obs_bldg_main',
        kind: 'building',
        name: '既有結構大樓 (15m高)',
        x: 17.5,
        z: 3.5,
        length: 6.0,
        width: 11.0,
        height: 15.0,
        rotationDeg: 0,
        safetyBuffer: 0,
      },
      {
        id: 'obs_wall_rear',
        kind: 'wall',
        name: '後方擋土牆 (Tail Swing 限制)',
        x: -7.2,
        z: 0,
        length: 1.0,
        width: 18,
        height: 4.2,
        rotationDeg: 0,
        safetyBuffer: 0,
      },
    ],
    waypoints: [
      { id: 'pick', label: '1. 起吊點 (Pick - 圍牆內側車道)', radius: 14.0, slewAngle: -62, elevation: 0.5, loadYaw: 0 },
      { id: 'via', label: '2. 越障高點 (Via - 越過 15m 大樓)', radius: 18.0, slewAngle: 8, elevation: 18.5, loadYaw: 0 },
      { id: 'set', label: '3. 落位點 (Set - 大樓後方平台)', radius: 24.5, slewAngle: 28, elevation: 0.5, loadYaw: 90 },
    ],
  },
  {
    id: 'deep_pit',
    name: '地庫深坑負高度吊裝 (Deep Pit -8.0m)',
    description: '模擬將機電設備從地面平板車吊起，越過深坑護欄後下放至 -8.0m 地庫底板',
    obstacles: [
      {
        id: 'obs_pit_1',
        kind: 'excavation',
        name: '地庫開挖深坑 (-8.0m)',
        x: 20.0,
        z: 0,
        length: 11.0,
        width: 13.0,
        height: 8.0,
        rotationDeg: 0,
        safetyBuffer: 0,
      },
      {
        id: 'obs_pit_guard',
        kind: 'wall',
        name: '深坑邊緣防墜護欄 (1.4m)',
        x: 14.1,
        z: 0,
        length: 0.4,
        width: 13.4,
        height: 1.4,
        rotationDeg: 0,
        safetyBuffer: 0,
      },
    ],
    waypoints: [
      { id: 'pick', label: '1. 起吊點 (地面平板拖車)', radius: 15.0, slewAngle: -48, elevation: 1.0, loadYaw: 0 },
      { id: 'via', label: '2. 深坑上方對位 (Via)', radius: 20.0, slewAngle: 0, elevation: 4.5, loadYaw: 0 },
      { id: 'set', label: '3. 地庫底板落位 (-7.5m)', radius: 20.0, slewAngle: 0, elevation: -7.5, loadYaw: 0 },
    ],
  },
  {
    id: 'powerline',
    name: '高壓電線旁受限工地 (Powerline Safety Zone)',
    description: '含架空高壓電線（3.5m 法定安全距離包絡圈）與工地組合屋之受限空間吊運檢核',
    obstacles: [
      {
        id: 'obs_pline_1',
        kind: 'powerline',
        name: '132kV 架空高壓電線',
        x: 23.0,
        z: 11.5,
        length: 0.6,
        width: 34.0,
        height: 24.0,
        rotationDeg: 32,
        safetyBuffer: 3.5,
      },
      {
        id: 'obs_office',
        kind: 'building',
        name: '工地雙層寫字樓貨櫃 (5.8m)',
        x: 14.0,
        z: -8.5,
        length: 6.5,
        width: 4.8,
        height: 5.8,
        rotationDeg: -15,
        safetyBuffer: 0,
      },
    ],
    waypoints: [
      { id: 'pick', label: '1. 起吊點 (貨櫃旁物料區)', radius: 16.0, slewAngle: -55, elevation: 0.5, loadYaw: 0 },
      { id: 'via', label: '2. 越過寫字樓貨櫃 (Via)', radius: 17.5, slewAngle: -15, elevation: 9.0, loadYaw: 0 },
      { id: 'set', label: '3. 落位點 (避開電線安全圈)', radius: 18.5, slewAngle: 12, elevation: 0.5, loadYaw: 0 },
    ],
  },
  {
    id: 'empty',
    name: '空曠標準平地 (Clear Site)',
    description: '無外部建築障礙物，僅檢核吊機主/副臂自身防撞與標準迴轉路徑',
    obstacles: [],
    waypoints: [
      { id: 'pick', label: '1. 起吊點 (Pick)', radius: 16.0, slewAngle: -40, elevation: 0.5, loadYaw: 0 },
      { id: 'via', label: '2. 吊升越障點 (Via)', radius: 18.0, slewAngle: 0, elevation: 18.0, loadYaw: 0 },
      { id: 'set', label: '3. 落位點 (Set)', radius: 22.0, slewAngle: 40, elevation: 0.5, loadYaw: 0 },
    ],
  },
];
