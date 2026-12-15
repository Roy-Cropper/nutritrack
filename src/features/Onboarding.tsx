import { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Upload } from 'lucide-react';
import { Field, NumberInput, Segmented, Notice } from '../ui/components';
import { TargetsForm, draftToValues, validateTargets, type TargetDraft, draftFromTargets } from './TargetsForm';
import { DEFAULT_MEALS, saveProfile, saveWeight, setTargets } from '../db/repo';
import { fromDisplayLength, fromDisplayWeight } from '../lib/calc';
import { today } from '../lib/dates';
import type { WeightUnit } from '../types';
import { useUI } from '../ui/UIContext';
import { RestoreSheet } from './settings/DataSheets';

export function Onboarding() {
  const ui = useUI();
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [unit, setUnit] = useState<WeightUnit>('kg');
  const [start, setStart] = useState<number | null>(null);
  const [current, setCurrent] = useState<number | null>(null);
  const [goal, setGoal] = useState<number | null>(null);
  const [height, setHeight] = useState<number | null>(null);
  const [targets, setTargetsDraft] = useState<TargetDraft>(draftFromTargets());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const lengthUnit = unit === 'kg' ? 'cm' : 'in';

  const next = () => {
    setError(null);
    if (step === 1) {
      if (!(start && start > 0) || !(current && current > 0) || !(goal && goal > 0)) return setError('Enter your starting, current and goal weights.');
    }
    if (step === 2) {
      const err = validateTargets(targets);
      if (err) return setError(err);
    }
    setStep((s) => s + 1);
  };

  /** Save whatever has been entered. Skipping keeps valid parts and leaves the rest unset (0 = not set). */
  const finish = async (skipping = false) => {
    setSaving(true);
    try {
      const now = Date.now();
      if (!skipping || !validateTargets(targets)) await setTargets(draftToValues(targets), today());
      if (current && current > 0) await saveWeight(today(), fromDisplayWeight(current, unit));
      await saveProfile({
        name: name.trim() || undefined,
        startWeightKg: start && start > 0 ? fromDisplayWeight(start, unit) : current && current > 0 ? fromDisplayWeight(current, unit) : 0,
        goalWeightKg: goal && goal > 0 ? fromDisplayWeight(goal, unit) : 0,
        heightCm: height ? fromDisplayLength(height, lengthUnit) : null,
        weightUnit: unit, lengthUnit, waterUnit: 'ml', theme: 'dark', meals: DEFAULT_MEALS,
        waterQuickAdd: [250, 330, 500], onboarded: true, createdAt: now, updatedAt: now,
      });
      // Ask the browser not to evict local data under storage pressure.
      navigator.storage?.persist?.().catch(() => {});
    } catch (e) {
      setError(`Could not save: ${(e as Error).message}`);
      setSaving(false);
    }
  };

  const steps = 4;
  return (
    <div className="onboard">
      <div className="row" style={{ gap: 12 }}>
        <img src="./pwa-192.png" alt="" width={44} height={44} style={{ borderRadius: 13 }} />
        <div>
          <h1 style={{ fontSize: '1.35rem' }}>NutriTrack</h1>
          <div className="small muted">Private food, fitness &amp; progress tracking</div>
        </div>
      </div>
      <div className="steps">{Array.from({ length: steps }, (_, i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div>

      <div className="grow stack" key={step} style={{ animation: 'rise .3s ease both' }}>
        {step === 0 && (
          <>
            <h2>Welcome</h2>
            <p className="muted">NutriTrack supports the programme you already follow. You enter your own allowance and targets, and it helps you log food, exercise, water and weight against them.</p>
            <Notice>Everything stays on this device. There are no accounts, no tracking, and no data is sent anywhere. The only exception is barcode lookups, which send the barcode number (and nothing else) to Open Food Facts.</Notice>
            <Field label="What should we call you? (optional)">
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="given-name" />
            </Field>
            <button className="btn ghost block" onClick={() => ui.push(<RestoreSheet />)}><Upload size={18} /> Restore from a backup instead</button>
          </>
        )}
        {step === 1 && (
          <>
            <h2>Your weight</h2>
            <Field label="Weight unit">
              <Segmented value={unit} onChange={setUnit} options={[{ value: 'kg', label: 'Kilograms (kg)' }, { value: 'lb', label: 'Pounds (lb)' }]} />
            </Field>
            <div className="form-grid">
              <Field label="Starting weight" hint="When you began your programme"><NumberInput value={start} onChange={setStart} suffix={unit} ariaLabel="Starting weight" /></Field>
              <Field label="Current weight"><NumberInput value={current} onChange={setCurrent} suffix={unit} ariaLabel="Current weight" /></Field>
              <Field label="Goal weight"><NumberInput value={goal} onChange={setGoal} suffix={unit} ariaLabel="Goal weight" /></Field>
              <Field label="Height (optional)"><NumberInput value={height} onChange={setHeight} suffix={lengthUnit} ariaLabel="Height" /></Field>
            </div>
          </>
        )}
        {step === 2 && (
          <>
            <h2>Your daily targets</h2>
            <p className="muted small">Enter the targets from your programme. You can change them any time, and past days keep the targets that applied then.</p>
            <TargetsForm value={targets} onChange={setTargetsDraft} waterUnit="ml" />
          </>
        )}
        {step === 3 && (
          <>
            <h2>All set{name.trim() ? `, ${name.trim()}` : ''}</h2>
            <div className="card col">
              <div className="row between"><span className="muted">Calories</span><b>{targets.kcal} kcal</b></div>
              <div className="row between"><span className="muted">Protein / Carbs / Fat</span><b>{targets.protein}g / {targets.carbs}g / {targets.fat}g</b></div>
              <div className="row between"><span className="muted">Water</span><b>{targets.waterMl} ml</b></div>
              <div className="row between"><span className="muted">Current → goal</span><b>{current} → {goal} {unit}</b></div>
            </div>
            <Notice>Tip: add NutriTrack to your home screen from the browser menu ("Install app" or "Add to Home screen") so it works offline like a regular app.</Notice>
          </>
        )}
        {error && <Notice kind="err">{error}</Notice>}
      </div>

      <div className="row" style={{ marginTop: 22 }}>
        {step > 0 && <button className="btn ghost lg" onClick={() => { setError(null); setStep(step - 1); }} aria-label="Back"><ArrowLeft size={20} /></button>}
        {step < steps - 1
          ? <button className="btn primary lg grow" onClick={next}>Continue <ArrowRight size={20} /></button>
          : <button className="btn primary lg grow" onClick={() => finish()} disabled={saving}><Check size={20} /> Start tracking</button>}
      </div>
      {step < steps - 1 && (
        <button className="btn ghost block" style={{ marginTop: 10, border: 0 }} disabled={saving} onClick={() => finish(true)}>
          Skip for now. I'll set this up later in Settings
        </button>
      )}
    </div>
  );
}
