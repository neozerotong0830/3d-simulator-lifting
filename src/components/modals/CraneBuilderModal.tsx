import React, { useEffect, useRef, useState } from 'react';
import { DEFAULT_CRANES } from '../../data/defaultCranes';
import { toast } from '../../endfield/fx.js';
import { CraneDatabase, CraneModel } from '../../types/crane';

interface CraneBuilderModalProps {
  isOpen: boolean;
  onClose: () => void;
  db: CraneDatabase;
  activeCraneId: string;
  onSaveCrane: (crane: CraneModel) => void;
  onDeleteCrane: (craneId: string) => void;
  onImportDb: (newDb: CraneDatabase) => void;
  onResetFactory: () => void;
}

function createBlankCrane(): CraneModel {
  const suffix = Math.floor(100 + Math.random() * 900);
  return {
    id: `custom_crane_${suffix}`,
    name: `自訂 100t 吊機 #${suffix}`,
    brand: 'Custom',
    type: 'All-Terrain Telescopic',
    isLattice: false,
    maxCap: 100,
    pivotOffsetX: 1.4,
    pivotHeightY: 2.8,
    boomWidth: 1.15,
    jibWidth: 0.65,
    headOffset: 0.4,
    tailSwing: 4.2,
    minAngle: 15,
    maxAngle: 82,
    mainBooms: [12, 24, 36, 48],
    jibs: [
      { length: 0, name: '無副臂 (Main Boom Only)', offsets: [0], weights: 0 },
      { length: 12, name: '12m 副臂 (Fly Jib)', offsets: [0, 20, 40], weights: 0.9 },
    ],
    counterweights: [
      { weight: 30, name: '30.0 t (全配重)', factor: 1.0 },
      { weight: 18, name: '18.0 t (減配重)', factor: 0.78 },
    ],
    hooks: [
      { id: 'h100', name: '100t 主吊鈎 (0.95t)', capacity: 100, weight: 0.95, height: 1.7 },
      { id: 'h30', name: '30t 副吊鈎 (0.45t)', capacity: 30, weight: 0.45, height: 1.3 },
    ],
    baseMoment: 340,
    isCustom: true,
  };
}

export const CraneBuilderModal: React.FC<CraneBuilderModalProps> = ({
  isOpen,
  onClose,
  db,
  activeCraneId,
  onSaveCrane,
  onDeleteCrane,
  onImportDb,
  onResetFactory,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedId, setSelectedId] = useState<string>(activeCraneId);
  const [draft, setDraft] = useState<CraneModel>(() =>
    structuredClone(db[activeCraneId] ?? Object.values(db)[0])
  );
  const [boomsInput, setBoomsInput] = useState<string>(() =>
    (db[activeCraneId]?.mainBooms ?? []).join(', ')
  );
  const [notice, setNotice] = useState<string>('');

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (isOpen && !dlg.open) {
      const current = db[activeCraneId] ?? Object.values(db)[0];
      if (current) {
        setSelectedId(current.id);
        setDraft(structuredClone(current));
        setBoomsInput(current.mainBooms.join(', '));
      }
      setNotice('');
      dlg.showModal();
    } else if (!isOpen && dlg.open) {
      dlg.close();
    }
  }, [isOpen, activeCraneId, db]);

  const selectCraneForEdit = (c: CraneModel) => {
    setSelectedId(c.id);
    setDraft(structuredClone(c));
    setBoomsInput(c.mainBooms.join(', '));
    setNotice('');
  };

  const handleExportJson = () => {
    const dataStr =
      'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(db, null, 2));
    const a = document.createElement('a');
    const today = new Date().toISOString().slice(0, 10);
    a.href = dataStr;
    a.download = `crane_load_chart_db_${today}.json`;
    a.click();
    toast('已匯出吊機資料庫 JSON。');
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as CraneDatabase;
        if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
          onImportDb(parsed);
          const first = Object.values(parsed)[0];
          selectCraneForEdit(first);
          toast('已匯入吊機資料庫。');
        }
      } catch {
        setNotice('JSON 檔案格式無效，請檢查內容。');
      }
    };
    reader.readAsText(file);
  };

  const handleSave = () => {
    const parsedBooms = boomsInput
      .split(',')
      .map((s) => parseFloat(s.trim()))
      .filter((n) => !Number.isNaN(n) && n >= 5)
      .sort((a, b) => a - b);

    const cleanCrane: CraneModel = {
      ...draft,
      id: draft.id.trim().replace(/\s+/g, '_') || `custom_${Date.now()}`,
      mainBooms: parsedBooms.length > 0 ? parsedBooms : [12, 24, 36],
    };
    onSaveCrane(cleanCrane);
    setSelectedId(cleanCrane.id);
    toast('已儲存吊機規格並套用。');
  };

  const isBuiltIn = Boolean(DEFAULT_CRANES[selectedId]);

  return (
    <dialog
      ref={dialogRef}
      className="modal"
      aria-labelledby="fleet-title"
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
              <span className="ef-eyebrow slash">FLEET DATABASE</span>
              <h2 id="fleet-title" style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800 }}>
                吊機資料庫與主副臂截面管理
              </h2>
            </div>

            <p className="ef-actions">
              <button type="button" className="ef-btn small" onClick={handleExportJson}>
                匯出 JSON
              </button>
              <button
                type="button"
                className="ef-btn small"
                onClick={() => fileInputRef.current?.click()}
              >
                匯入 JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={handleImportJson}
              />
              <button type="button" className="ef-btn small" onClick={onClose}>
                關閉
              </button>
            </p>
          </header>

          <div className="body">
            <div className="fleet">
              {/* Left Fleet Directory */}
              <div className="fleet-list">
                <div className="sec-head" style={{ marginBottom: '0.35rem' }}>
                  <span className="ef-field">共 {Object.keys(db).length} 台機型</span>
                  <button
                    type="button"
                    className="ef-btn small"
                    onClick={() => selectCraneForEdit(createBlankCrane())}
                  >
                    + 新增機型
                  </button>
                </div>

                {Object.values(db).map((c, idx) => (
                  <button
                    key={c.id}
                    type="button"
                    className="fleet-item"
                    aria-current={selectedId === c.id ? 'true' : undefined}
                    onClick={() => selectCraneForEdit(c)}
                  >
                    <span className="ef-field">
                      No.{String(idx + 1).padStart(2, '0')} │ {c.brand} │{' '}
                      {DEFAULT_CRANES[c.id] ? '內建' : '自訂'}
                    </span>
                    <span className="nm">{c.name}</span>
                    <span className="ef-field">
                      上限 {c.maxCap}t │ 主臂寬 {c.boomWidth}m / 副臂寬 {c.jibWidth}m
                    </span>
                  </button>
                ))}

                <button
                  type="button"
                  className="ef-btn small mt"
                  onClick={() => {
                    onResetFactory();
                    const defFirst = Object.values(DEFAULT_CRANES)[0];
                    selectCraneForEdit(defFirst);
                    toast('已還原預設五台吊機資料庫。');
                  }}
                >
                  還原原廠預設機庫
                </button>
              </div>

              {/* Right Spec Form */}
              <div className="stack ef-form">
                {notice && (
                  <p className="ef-notice" data-flag="錯誤">
                    {notice}
                  </p>
                )}

                <div className="sec-head" style={{ marginBottom: 0 }}>
                  <div className="ef-pair">
                    <span className="ef-eyebrow slash">01 / IDENTITY</span>
                    <h2>機型識別與底盤結構</h2>
                  </div>
                  <div className="chips">
                    <button
                      type="button"
                      className="ef-btn small"
                      onClick={() =>
                        selectCraneForEdit({
                          ...structuredClone(draft),
                          id: `${draft.id}_copy`,
                          name: `${draft.name} (副本)`,
                          isCustom: true,
                        })
                      }
                    >
                      複製機型
                    </button>
                    {!isBuiltIn && Object.keys(db).length > 1 && (
                      <button
                        type="button"
                        className="ef-btn small danger"
                        onClick={() => {
                          onDeleteCrane(draft.id);
                          const remaining = Object.values(db).find((c) => c.id !== draft.id);
                          if (remaining) selectCraneForEdit(remaining);
                          toast('已刪除自訂機型。');
                        }}
                      >
                        刪除此機型
                      </button>
                    )}
                  </div>
                </div>

                <div className="g2">
                  <label className="field" style={{ gridColumn: 'span 2' }}>
                    <span>顯示名稱</span>
                    <input
                      type="text"
                      value={draft.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>品牌</span>
                    <input
                      type="text"
                      value={draft.brand}
                      onChange={(e) => setDraft({ ...draft, brand: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>系統代號 ID</span>
                    <input
                      type="text"
                      value={draft.id}
                      onChange={(e) => setDraft({ ...draft, id: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>吊臂與底盤結構</span>
                    <select
                      value={draft.isLattice ? 'lattice' : 'telescopic'}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          isLattice: e.target.value === 'lattice',
                          type:
                            e.target.value === 'lattice'
                              ? 'Heavy Duty Crawler Crane'
                              : 'All-Terrain Telescopic',
                        })
                      }
                    >
                      <option value="lattice">格構式桁架臂 + 履帶底盤</option>
                      <option value="telescopic">多節油壓伸縮臂 + 輪式支腿底盤</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>最大額定吊重 (t)</span>
                    <input
                      type="number"
                      value={draft.maxCap}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          maxCap: Math.max(5, parseFloat(e.target.value) || 50),
                        })
                      }
                    />
                  </label>
                </div>

                <div className="divide stack">
                  <div className="ef-pair">
                    <span className="ef-eyebrow slash">02 / SECTION GEOMETRY</span>
                    <h2 style={{ margin: 0, fontSize: '1rem' }}>主臂與副臂幾何截面尺寸</h2>
                  </div>

                  <div className="g4">
                    {[
                      { label: '主臂截面寬 (m)', key: 'boomWidth', step: 0.05 },
                      { label: '副臂截面寬 (m)', key: 'jibWidth', step: 0.05 },
                      { label: '鉸點水平偏移 (m)', key: 'pivotOffsetX', step: 0.1 },
                      { label: '鉸點離地高度 (m)', key: 'pivotHeightY', step: 0.1 },
                      { label: '滑輪偏心距 (m)', key: 'headOffset', step: 0.05 },
                      { label: '尾迴轉半徑 (m)', key: 'tailSwing', step: 0.1 },
                      { label: '最小工作仰角 (°)', key: 'minAngle', step: 1 },
                      { label: '最大工作仰角 (°)', key: 'maxAngle', step: 1 },
                    ].map((f) => (
                      <label key={f.key} className="field">
                        <span>{f.label}</span>
                        <input
                          type="number"
                          step={f.step}
                          value={(draft as any)[f.key]}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              [f.key]: parseFloat(e.target.value) || 0,
                            })
                          }
                        />
                      </label>
                    ))}
                  </div>
                </div>

                <div className="divide g2">
                  <label className="field">
                    <span>可用主臂長度清單 (m，逗號分隔)</span>
                    <input
                      type="text"
                      value={boomsInput}
                      onChange={(e) => setBoomsInput(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>基準穩定力矩 (t·m)</span>
                    <input
                      type="number"
                      value={draft.baseMoment ?? Math.round(draft.maxCap * 3.4)}
                      onChange={(e) =>
                        setDraft({ ...draft, baseMoment: parseFloat(e.target.value) || 200 })
                      }
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>

          <footer>
            <span className="ef-field">相容原版 2D 吊機庫 JSON 結構匯入與匯出</span>
            <p className="ef-actions" style={{ margin: 0 }}>
              <button type="button" className="ef-btn" onClick={onClose}>
                取消
              </button>
              <button type="button" className="ef-btn go" onClick={handleSave}>
                儲存規格並套用
              </button>
            </p>
          </footer>
        </div>
      )}
    </dialog>
  );
};
