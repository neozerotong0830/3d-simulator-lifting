import React, { useEffect, useRef, useState } from 'react';
import { toast } from '../../endfield/fx.js';
import {
  GroundWindInputs,
  LiftWaypoint,
  PathAuditSummary,
  SiteObstacle,
  SimulationInputs,
  SimulationResult,
} from '../../types/crane';

interface LiftingPlanReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  sim: SimulationResult;
  inputs: SimulationInputs;
  obstacles: SiteObstacle[];
  waypoints: LiftWaypoint[];
  pathAudit: PathAuditSummary;
  groundWind: GroundWindInputs;
  onUpdateGroundWind: (patch: Partial<GroundWindInputs>) => void;
  captureSnapshotDataUrl: () => string | null;
  onExportProjectJson: () => void;
  onImportProjectJson: (file: File) => void;
}

export const LiftingPlanReportModal: React.FC<LiftingPlanReportModalProps> = ({
  isOpen,
  onClose,
  sim,
  inputs,
  obstacles,
  waypoints,
  pathAudit,
  groundWind,
  onUpdateGroundWind,
  captureSnapshotDataUrl,
  onExportProjectJson,
  onImportProjectJson,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [snapshotUrl, setSnapshotUrl] = useState<string | null>(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (isOpen && !dlg.open) {
      setSnapshotUrl(captureSnapshotDataUrl());
      dlg.showModal();
    } else if (!isOpen && dlg.open) {
      dlg.close();
    }
  }, [isOpen, captureSnapshotDataUrl]);

  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '.');

  const handlePrintPdf = () => {
    const printWin = window.open('', '_blank', 'width=1024,height=900');
    if (!printWin) return;

    const isAlert = sim.verdictLevel !== 'SAFE';
    const html = `<!DOCTYPE html>
<html lang="zh-HK">
<head>
  <meta charset="UTF-8" />
  <title>工程吊運計劃書 - ${groundWind.projectTitle}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: "Noto Sans TC", "Microsoft JhengHei", sans-serif;
      color: #161616;
      background: #f3f1ea;
      margin: 0;
      padding: 0;
      font-size: 11px;
      line-height: 1.45;
    }
    .tri { display: grid; grid-template-columns: repeat(3, 1fr); height: 3px; }
    .tri i:nth-child(1) { background: #ff00f0; }
    .tri i:nth-child(2) { background: #ffb31f; }
    .tri i:nth-child(3) { background: #00ffa2; }
    .page { padding: 18px 26px; background: #fffefa; max-width: 980px; margin: 0 auto; }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-bottom: 2px solid #161616;
      padding-bottom: 10px;
      margin-bottom: 12px;
    }
    .eyebrow {
      font-size: 9px;
      font-weight: 700;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: #5c5c5c;
    }
    .title { font-size: 18px; font-weight: 800; margin: 2px 0 0; }
    .stamp {
      padding: 6px 14px;
      font-weight: 800;
      font-size: 12px;
      letter-spacing: 0.05em;
      background: ${isAlert ? '#ffb31f' : '#161616'};
      color: ${isAlert ? '#161616' : '#fffefa'};
      border: 1px solid #161616;
    }
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      border: 1px solid #161616;
      margin-bottom: 12px;
    }
    .meta-grid > div {
      padding: 6px 10px;
      border-right: 1px solid #dcd8cc;
    }
    .meta-grid > div:last-child { border-right: 0; }
    .meta-label { font-size: 9px; color: #5c5c5c; letter-spacing: 0.08em; text-transform: uppercase; }
    .meta-val { font-weight: 700; font-size: 11px; margin-top: 1px; }
    .snapshot-box {
      border: 1px solid #161616;
      margin-bottom: 12px;
      background: #e9e7df;
      text-align: center;
    }
    .snapshot-box img {
      max-height: 245px;
      width: 100%;
      object-fit: contain;
      display: block;
    }
    .grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      margin-bottom: 10px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10.5px;
      font-variant-numeric: tabular-nums;
    }
    th, td {
      border-bottom: 1px solid #dcd8cc;
      padding: 4px 6px;
      text-align: left;
    }
    th {
      color: #5c5c5c;
      font-weight: 600;
      width: 42%;
    }
    .sec-title {
      font-size: 11px;
      font-weight: 800;
      margin: 4px 0 4px;
      padding-bottom: 3px;
      border-bottom: 2px solid #161616;
    }
    .sign-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 12px;
      margin-top: 14px;
    }
    .sign-box {
      border: 1px solid #161616;
      padding: 8px 10px;
      height: 68px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    @media print {
      body { background: #ffffff; }
      .page { padding: 8px 12px; }
    }
  </style>
</head>
<body>
  <div class="tri"><i></i><i></i><i></i></div>
  <div class="page">
    <div class="header">
      <div>
        <div class="eyebrow">// ENGINEERING LIFTING PLAN │ HK CoP & EN 13414</div>
        <h1 class="title">工程吊機吊運安全檢核計劃書</h1>
      </div>
      <div class="stamp">${sim.verdictCode} │ LMI ${sim.utilizationPct.toFixed(1)}%</div>
    </div>

    <div class="meta-grid">
      <div><div class="meta-label">Project / 工程項目</div><div class="meta-val">${groundWind.projectTitle}</div></div>
      <div><div class="meta-label">Location / 吊運區域</div><div class="meta-val">${groundWind.siteLocation}</div></div>
      <div><div class="meta-label">Prepared By / 編製人</div><div class="meta-val">${groundWind.preparedBy}</div></div>
      <div><div class="meta-label">Date / 日期</div><div class="meta-val">${today}</div></div>
    </div>

    ${
      snapshotUrl
        ? `<div class="snapshot-box"><img src="${snapshotUrl}" alt="3D 吊運模擬圖" /></div>`
        : ''
    }

    <div class="grid-2">
      <div>
        <div class="sec-title">// 01 吊機規格與幾何配置</div>
        <table>
          <tr><th>吊機品牌及型號</th><td>${sim.crane.name}</td></tr>
          <tr><th>主臂長度 / 仰角</th><td>${inputs.mainBoomLength} m / ${sim.mainBoomAngleDeg.toFixed(1)}° (截面 ${sim.crane.boomWidth}m)</td></tr>
          <tr><th>副臂配置 / 傾角</th><td>${sim.jib.length > 0 ? `${sim.jib.length} m (${sim.jibOffsetDeg}° / 仰角 ${sim.jibAngleDeg.toFixed(1)}°)` : '無副臂'}</td></tr>
          <tr><th>配重 / 尾迴轉半徑</th><td>${sim.cw.name} / ${sim.crane.tailSwing} m</td></tr>
          <tr><th>工作半徑 / 迴轉角</th><td><b>R ${sim.clampedRadius.toFixed(1)} m</b> / ${inputs.slewAngle}°</td></tr>
          <tr><th>滑輪高 / 吊鈎高</th><td>${sim.sheaveHeight.toFixed(1)} m / ${sim.hookElevation.toFixed(1)} m</td></tr>
        </table>
      </div>

      <div>
        <div class="sec-title">// 02 吊重、索具張力與負載率</div>
        <table>
          <tr><th>貨物尺寸及淨重</th><td>${inputs.loadLength} × ${inputs.loadWidth} × ${inputs.loadHeight} m │ <b>${inputs.loadWeight.toFixed(2)} t</b></td></tr>
          <tr><th>吊鈎及索具自重</th><td>鈎 ${sim.hook.weight.toFixed(2)} t + 索具 ${inputs.riggingWeight.toFixed(2)} t = ${sim.tareWeight.toFixed(2)} t</td></tr>
          <tr><th>總吊重 / 額定 SWL</th><td><b>${sim.grossLoad.toFixed(2)} t / ${sim.swl.toFixed(1)} t</b> (餘裕 ${sim.netMargin >= 0 ? '+' : ''}${sim.netMargin.toFixed(2)} t)</td></tr>
          <tr><th>LMI 負載率</th><td><b>${sim.utilizationPct.toFixed(1)}%</b></td></tr>
          <tr><th>吊索腿數與吊樑</th><td>${inputs.slingLegs} 腿 (${inputs.beamType === 'none' ? '無吊樑' : inputs.beamType}) │ 索長 ${sim.computedSlingLength.toFixed(2)} m</td></tr>
          <tr><th>對角夾角 / 單腿拉力</th><td>${sim.computedApexAngleDeg.toFixed(1)}° / ${sim.singleLegTension.toFixed(2)} t (EN ×${sim.enModeFactor})</td></tr>
        </table>
      </div>
    </div>

    <div class="grid-2">
      <div>
        <div class="sec-title">// 03 空間防撞淨空、地基比壓與風載</div>
        <table>
          <tr><th>主臂 / 副臂最小淨空</th><td>主臂 ${sim.mainBoomClearance.distance.toFixed(2)} m / 副臂 ${sim.jibClearance ? `${sim.jibClearance.distance.toFixed(2)} m` : '未裝'}</td></tr>
          <tr><th>工地障礙物最小淨距</th><td>${sim.siteCheck.worstHit ? `${sim.siteCheck.worstHit.effectiveClearance.toFixed(2)} m (${sim.siteCheck.worstHit.obstacleName})` : '無外部障礙物'}</td></tr>
          <tr><th>最大支腿反力 / 墊板</th><td><b>${sim.groundWind.maxCornerTonnes.toFixed(1)} t</b> │ 墊板 ${sim.groundWind.matAreaM2} m²</td></tr>
          <tr><th>最大接地比壓 / 許容值</th><td><b>${sim.groundWind.maxBearingKpa.toFixed(0)} kPa</b> / ${groundWind.allowableBearingKpa} kPa (${sim.groundWind.bearingUtilizationPct.toFixed(0)}%)</td></tr>
          <tr><th>現場風速 / 迎風推力</th><td>${groundWind.windSpeedMs} m/s (上限 ${groundWind.maxAllowedWindMs} m/s) │ ${sim.groundWind.windAreaM2} m² / ${sim.groundWind.windForceKn} kN</td></tr>
        </table>
      </div>

      <div>
        <div class="sec-title">// 04 多步驟吊運路徑審核</div>
        <table>
          <tr><th>步驟</th><th>半徑</th><th>迴轉角</th><th>離地高</th></tr>
          ${waypoints
            .map(
              (w, i) =>
                `<tr><td>No.0${i + 1} ${w.label.replace(/^\d+\.\s*/, '')}</td><td>${w.radius.toFixed(1)} m</td><td>${w.slewAngle}°</td><td>${w.elevation.toFixed(1)} m</td></tr>`
            )
            .join('')}
          <tr><th>全路徑掃描</th><td colspan="3"><b>${
            pathAudit.hasDanger ? '存在風險 FAIL' : '全路徑合格 PASS'
          }</b> │ 峰值 LMI ${pathAudit.peakUtilizationPct.toFixed(1)}%</td></tr>
        </table>
      </div>
    </div>

    <div class="sign-grid">
      <div class="sign-box"><div><b>編製 (Lifting Planner / AP)</b><br/>${groundWind.preparedBy}</div><div>簽署及日期：_________________</div></div>
      <div class="sign-box"><div><b>審核 (Safety Officer)</b></div><div>簽署及日期：_________________</div></div>
      <div class="sign-box"><div><b>批准 (Site Agent / Engineer)</b></div><div>簽署及日期：_________________</div></div>
    </div>
  </div>
  <script>window.onload = () => { setTimeout(() => window.print(), 250); };</script>
</body>
</html>`;

    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
  };

  const handleDownloadSnapshot = () => {
    const url = snapshotUrl ?? captureSnapshotDataUrl();
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `3d_lifting_plan_${sim.crane.id}_R${sim.clampedRadius}m.png`;
    a.click();
    toast('已下載 3D 模擬截圖。');
  };

  return (
    <dialog
      ref={dialogRef}
      className="modal"
      aria-labelledby="report-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      {isOpen && (
        <div className="sheet">
          <header>
            <div className="ef-pair">
              <span className="ef-eyebrow slash">LIFTING PLAN & ARCHIVE</span>
              <h2 id="report-title" style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800 }}>
                工程吊運計劃書與專案存取
              </h2>
            </div>

            <p className="ef-actions">
              <button
                type="button"
                className="ef-btn small"
                onClick={() => {
                  onExportProjectJson();
                  toast('已儲存專案檔 JSON。');
                }}
              >
                儲存專案 JSON
              </button>
              <button
                type="button"
                className="ef-btn small"
                onClick={() => fileRef.current?.click()}
              >
                載入專案 JSON
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    onImportProjectJson(f);
                    toast('已載入專案檔。');
                  }
                }}
              />
              <button type="button" className="ef-btn small" onClick={onClose}>
                關閉
              </button>
            </p>
          </header>

          <div className="body stack">
            <div className="g3 ef-form">
              <label className="field">
                <span>工程項目名稱</span>
                <input
                  type="text"
                  value={groundWind.projectTitle}
                  onChange={(e) => onUpdateGroundWind({ projectTitle: e.target.value })}
                />
              </label>
              <label className="field">
                <span>工地吊運區域</span>
                <input
                  type="text"
                  value={groundWind.siteLocation}
                  onChange={(e) => onUpdateGroundWind({ siteLocation: e.target.value })}
                />
              </label>
              <label className="field">
                <span>編製工程師 / AP</span>
                <input
                  type="text"
                  value={groundWind.preparedBy}
                  onChange={(e) => onUpdateGroundWind({ preparedBy: e.target.value })}
                />
              </label>
            </div>

            <div className="g2">
              <div className="ef-panel" style={{ padding: '0.75rem' }}>
                <div className="sec-head" style={{ marginBottom: '0.5rem' }}>
                  <span className="ef-eyebrow slash">3D SNAPSHOT</span>
                  <button
                    type="button"
                    className="ef-btn small"
                    onClick={() => setSnapshotUrl(captureSnapshotDataUrl())}
                  >
                    重新擷取視角
                  </button>
                </div>
                {snapshotUrl ? (
                  <img src={snapshotUrl} alt="3D 吊運模擬圖預覽" className="snap" />
                ) : (
                  <p className="ef-empty">尚未擷取到 3D 畫面。</p>
                )}
              </div>

              <div className="ef-panel">
                <div className="ef-pair" style={{ marginBottom: '0.5rem' }}>
                  <span className="ef-eyebrow slash">SUMMARY</span>
                  <h2 style={{ margin: 0, fontSize: '1rem' }}>安全檢核摘要</h2>
                </div>
                <ul className="ef-ledger">
                  <li>
                    <span>綜合判定</span>
                    <span className={`ef-field ${sim.verdictLevel !== 'SAFE' ? 'warn' : ''}`}>
                      {sim.verdictCode}
                    </span>
                  </li>
                  <li>
                    <span>吊機與配重</span>
                    <span className="ef-field">
                      {sim.crane.brand} │ {sim.cw.weight}t CW
                    </span>
                  </li>
                  <li>
                    <span>吊臂配置</span>
                    <span className="ef-field">
                      主臂 {inputs.mainBoomLength}m
                      {sim.jib.length > 0 ? ` + 副臂 ${sim.jib.length}m (${sim.jibOffsetDeg}°)` : ''}
                    </span>
                  </li>
                  <li>
                    <span>總吊重 / 額定 SWL / 負載率</span>
                    <span className="ef-field">
                      {sim.grossLoad.toFixed(2)}t / {sim.swl.toFixed(1)}t ({sim.utilizationPct.toFixed(1)}%)
                    </span>
                  </li>
                  <li>
                    <span>吊索對角 / 單腿張力</span>
                    <span className="ef-field">
                      {inputs.slingLegs}腿 │ {sim.computedApexAngleDeg.toFixed(1)}° │{' '}
                      {sim.singleLegTension.toFixed(2)}t
                    </span>
                  </li>
                  <li>
                    <span>主臂 / 副臂三維淨空</span>
                    <span className="ef-field">
                      {sim.mainBoomClearance.distance.toFixed(2)}m /{' '}
                      {sim.jibClearance ? `${sim.jibClearance.distance.toFixed(2)}m` : '未裝'}
                    </span>
                  </li>
                  <li>
                    <span>工地障礙物最小淨距</span>
                    <span className="ef-field">
                      {sim.siteCheck.minSiteClearance !== null
                        ? `${sim.siteCheck.minSiteClearance.toFixed(2)}m (${obstacles.length} 項)`
                        : '無障礙物'}
                    </span>
                  </li>
                  <li>
                    <span>最大支腿反力 / 接地比壓</span>
                    <span className="ef-field">
                      {sim.groundWind.maxCornerTonnes.toFixed(1)}t │{' '}
                      {sim.groundWind.maxBearingKpa.toFixed(0)} / {groundWind.allowableBearingKpa} kPa
                    </span>
                  </li>
                  <li>
                    <span>全路徑掃描結論</span>
                    <span className={`ef-field ${pathAudit.hasDanger ? 'warn' : ''}`}>
                      {pathAudit.hasDanger ? '發現風險' : '全程合格'} (峰值{' '}
                      {pathAudit.peakUtilizationPct.toFixed(1)}%)
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <footer>
            <span className="ef-field">
              日期 {today} │ 列印視窗選擇「另存為 PDF」即可輸出 A4 計劃書
            </span>
            <p className="ef-actions" style={{ margin: 0 }}>
              <button type="button" className="ef-btn" onClick={handleDownloadSnapshot}>
                下載截圖 PNG
              </button>
              <button type="button" className="ef-btn go" onClick={handlePrintPdf}>
                列印 / 輸出 A4 PDF 計劃書
              </button>
            </p>
          </footer>
        </div>
      )}
    </dialog>
  );
};
