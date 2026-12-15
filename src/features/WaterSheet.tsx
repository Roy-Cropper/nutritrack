import { useState } from 'react';
import { Droplets, Plus, Trash2 } from 'lucide-react';
import { Sheet, useUI } from '../ui/UIContext';
import { Empty, NumberInput, Ring } from '../ui/components';
import { db } from '../db/db';
import * as repo from '../db/repo';
import { formatWater, targetProgress } from '../lib/calc';
import { useDay, useP, useTargets } from '../hooks';
import { formatDayLabel } from '../lib/dates';

export function WaterSheet({ date }: { date: string }) {
  const ui = useUI();
  const profile = useP();
  const targets = useTargets(date);
  const day = useDay(date);
  const [custom, setCustom] = useState<number | null>(null);
  const unit = profile.waterUnit;
  const p = targetProgress(day.waterMl, targets?.waterMl);

  const add = async (ml: number) => {
    if (!(ml > 0)) return;
    await repo.addWater(date, ml);
    ui.toast(`Added ${formatWater(ml, unit)}`);
  };
  const remove = async (id: string) => {
    const e = await db.water.get(id);
    await db.water.delete(id);
    if (e) ui.toast(`Removed ${formatWater(e.ml, unit)}`, { action: { label: 'Undo', run: () => db.water.put(e) } });
  };

  return (
    <Sheet title={`Water · ${formatDayLabel(date)}`} full>
      <div className="stack">
        <div className="center" style={{ display: 'grid', placeItems: 'center' }}>
          <Ring size={180} stroke={16} fraction={p?.fraction ?? 0} color="var(--water)">
            <div>
              <Droplets size={20} color="var(--water)" />
              <div className="big num" style={{ fontSize: '1.8rem' }}>{formatWater(day.waterMl, unit)}</div>
              <div className="lbl">of {targets ? formatWater(targets.waterMl, unit) : '—'}</div>
            </div>
          </Ring>
          {p && <div className="small muted" style={{ marginTop: 8 }}>{p.exceeded || p.remaining === 0 ? 'Target reached' : `${formatWater(p.remaining, unit)} to go`} · {Math.round(p.percent)}%</div>}
        </div>
        <div className="grid-3">
          {profile.waterQuickAdd.map((ml) => (
            <button key={ml} className="btn lg" onClick={() => add(ml)} style={{ flexDirection: 'column', gap: 0, height: 64 }}>
              <span className="row" style={{ gap: 4 }}><Plus size={16} />{formatWater(ml, unit)}</span>
            </button>
          ))}
        </div>
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (custom) { add(unit === 'l' ? custom * 1000 : custom); setCustom(null); } }}>
          <div className="grow"><NumberInput value={custom} onChange={setCustom} suffix={unit === 'l' ? 'L' : 'ml'} placeholder="Custom amount" ariaLabel="Custom water amount" /></div>
          <button className="btn primary" type="submit" disabled={!custom}><Plus size={18} /> Add</button>
        </form>
        <div>
          <div className="label" style={{ marginBottom: 6 }}>Entries</div>
          {day.water.length ? (
            <div className="card flush list">
              {[...day.water].reverse().map((w) => (
                <div key={w.id} className="item">
                  <Droplets size={18} color="var(--water)" />
                  <div className="grow"><div className="title">{formatWater(w.ml, unit)}</div><div className="meta">{new Date(w.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div></div>
                  <button className="icon-btn plain sm" onClick={() => remove(w.id)} aria-label="Remove entry"><Trash2 size={18} /></button>
                </div>
              ))}
            </div>
          ) : <Empty icon={<Droplets />} title="No water logged" text="Tap a quick-add button above." />}
        </div>
      </div>
    </Sheet>
  );
}
