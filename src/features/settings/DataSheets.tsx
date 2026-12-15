import { useRef, useState } from 'react';
import { Download, FileJson, FileSpreadsheet, Upload, AlertTriangle, Trash2 } from 'lucide-react';
import { Sheet, useUI } from '../../ui/UIContext';
import { Notice, Segmented } from '../../ui/components';
import { db } from '../../db/db';
import { clearAllData, DEFAULT_MEALS } from '../../db/repo';
import { diaryCSV, downloadFile, exerciseCSV, exportAll, importBackup, validateBackup, weightCSV, type ValidationResult } from '../../lib/backup';
import { today } from '../../lib/dates';

export function ExportSheet() {
  const ui = useUI();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { ui.toast(`Export failed: ${(e as Error).message}`, { kind: 'error' }); } finally { setBusy(false); }
  };
  const json = () => run(async () => {
    const data = await exportAll();
    downloadFile(`nutritrack-backup-${today()}.json`, JSON.stringify(data, null, 1), 'application/json');
    localStorage.setItem('lastBackup', String(Date.now()));
    ui.toast('Backup downloaded');
  });
  const csv = (kind: 'diary' | 'weight' | 'exercise') => run(async () => {
    const profile = await db.profile.get('profile');
    const content = kind === 'diary' ? diaryCSV(await db.diary.toArray(), profile?.meals ?? DEFAULT_MEALS)
      : kind === 'weight' ? weightCSV(await db.weights.toArray()) : exerciseCSV(await db.exercise.toArray());
    downloadFile(`nutritrack-${kind}-${today()}.csv`, '﻿' + content, 'text/csv;charset=utf-8');
    ui.toast('CSV downloaded');
  });
  const last = Number(localStorage.getItem('lastBackup') || 0);
  return (
    <Sheet title="Export data">
      <div className="stack">
        <div className="card stack">
          <div className="row"><FileJson size={22} color="var(--accent)" /><div><h3>Full backup (JSON)</h3><p className="small muted">Everything: profile, targets, foods, diary, recipes, exercise, weight, measurements and water. Use it to restore or move to a new phone.</p></div></div>
          <button className="btn primary block" onClick={json} disabled={busy}><Download size={18} /> Download backup</button>
          <p className="tiny faint">{last ? `Last backup: ${new Date(last).toLocaleString()}` : 'No backup made from this device yet.'}</p>
        </div>
        <div className="card stack">
          <div className="row"><FileSpreadsheet size={22} color="var(--teal)" /><div><h3>Spreadsheet (CSV)</h3><p className="small muted">Opens in Excel, LibreOffice or Google Sheets.</p></div></div>
          <div className="grid-3">
            <button className="btn" onClick={() => csv('diary')} disabled={busy}>Food diary</button>
            <button className="btn" onClick={() => csv('weight')} disabled={busy}>Weight</button>
            <button className="btn" onClick={() => csv('exercise')} disabled={busy}>Exercise</button>
          </div>
        </div>
      </div>
    </Sheet>
  );
}

export function RestoreSheet() {
  const ui = useUI();
  const input = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<ValidationResult | null>(null);
  const [fileName, setFileName] = useState('');
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [busy, setBusy] = useState(false);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setFileName(f.name);
    try {
      const text = await f.text();
      setResult(validateBackup(JSON.parse(text)));
    } catch {
      setResult({ ok: false, errors: ['The file could not be read as JSON.'], warnings: [], counts: {} });
    }
  };

  const restore = async () => {
    if (!result?.data) return;
    const ok = await ui.confirm(mode === 'replace'
      ? { title: 'Replace all data?', message: 'Everything currently in NutriTrack on this device will be deleted and replaced with the backup. This cannot be undone. Consider exporting a backup first.', confirmLabel: 'Replace everything', danger: true }
      : { title: 'Merge backup?', message: 'Records from the backup will be added. Existing records are kept, never overwritten.', confirmLabel: 'Merge' });
    if (!ok) return;
    setBusy(true);
    try {
      const r = await importBackup(result.data, mode);
      ui.toast(mode === 'replace' ? `Restored ${r.added} records` : `Added ${r.added} records${r.skipped ? `, kept ${r.skipped} existing` : ''}`);
      ui.closeAll();
    } catch (e) {
      ui.toast(`Restore failed: ${(e as Error).message}. No changes were made.`, { kind: 'error' });
    } finally { setBusy(false); }
  };

  const total = result ? Object.values(result.counts).reduce((a, b) => a + (b ?? 0), 0) : 0;
  return (
    <Sheet title="Restore from backup" full
      footer={result?.ok ? <button className={`btn lg block ${mode === 'replace' ? 'danger' : 'primary'}`} onClick={restore} disabled={busy}><Upload size={18} /> {mode === 'replace' ? 'Replace with backup' : 'Merge backup'}</button> : undefined}>
      <div className="stack">
        <input ref={input} type="file" accept="application/json,.json" hidden onChange={(e) => pick(e.target.files?.[0])} />
        <button className="btn block lg" onClick={() => input.current?.click()}><FileJson size={20} /> {fileName ? 'Choose a different file' : 'Choose backup file'}</button>
        {fileName && <p className="small muted center">{fileName}</p>}
        {result && !result.ok && <Notice kind="err"><b>This backup can't be used.</b><ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{result.errors.map((e, i) => <li key={i}>{e}</li>)}</ul></Notice>}
        {result?.ok && (
          <>
            <Notice kind="ok">Backup is valid: {total} records{result.data?.exportedAt ? `, made ${new Date(result.data.exportedAt).toLocaleString()}` : ''}.</Notice>
            <div className="card tight">
              <table className="ntable"><tbody>
                {Object.entries(result.counts).map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}
              </tbody></table>
            </div>
            {result.warnings.map((w, i) => <Notice key={i} kind="warn">{w}</Notice>)}
            <Segmented value={mode} onChange={setMode} options={[{ value: 'merge', label: 'Merge (keep existing)' }, { value: 'replace', label: 'Replace all' }]} />
            {mode === 'replace'
              ? <Notice kind="warn"><AlertTriangle size={14} style={{ verticalAlign: -2 }} /> Replace deletes all current data on this device first.</Notice>
              : <p className="small muted">Merge only adds records that aren't already here. Nothing is overwritten.</p>}
          </>
        )}
      </div>
    </Sheet>
  );
}

export function ClearDataSheet() {
  const ui = useUI();
  const [text, setText] = useState('');
  const clear = async () => {
    const ok = await ui.confirm({ title: 'Delete all data?', message: 'This permanently removes everything stored by NutriTrack on this device.', confirmLabel: 'Delete everything', danger: true });
    if (!ok) return;
    await clearAllData();
    localStorage.removeItem('lastBackup');
    sessionStorage.clear();
    // Reload to re-run first-time setup on a fresh database (starter foods re-seeded).
    await db.delete();
    location.reload();
  };
  return (
    <Sheet title="Clear all data">
      <div className="stack">
        <Notice kind="err">This deletes your profile, targets, food diary, foods, recipes, exercise, weight, measurements and water records from this device. It cannot be undone.</Notice>
        <button className="btn block" onClick={() => ui.push(<ExportSheet />)}><Download size={18} /> Export a backup first</button>
        <label className="field"><span className="label">Type DELETE to confirm</span><input className="input" value={text} onChange={(e) => setText(e.target.value)} autoCapitalize="characters" /></label>
        <button className="btn danger block lg" disabled={text.trim().toUpperCase() !== 'DELETE'} onClick={clear}><Trash2 size={18} /> Delete all data</button>
      </div>
    </Sheet>
  );
}
