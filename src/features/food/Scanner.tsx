import { useEffect, useRef, useState } from 'react';
import type { IScannerControls } from '@zxing/browser';
import { CameraOff, Flashlight, Keyboard, PlusCircle, RotateCcw, Search, WifiOff } from 'lucide-react';
import { Sheet, useUI } from '../../ui/UIContext';
import { Notice, Spinner } from '../../ui/components';
import * as repo from '../../db/repo';
import { expandUpcE, isValidGtin, lookupBarcode, normaliseBarcode } from '../../lib/off';
import { PortionSheet } from './PortionSheet';
import { FoodEditor } from './FoodEditor';

interface Ctx { date: string; meal: string }

// The decoder is loaded on demand so it doesn't slow down app start-up.
async function createReader() {
  const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import('@zxing/browser'), import('@zxing/library')]);
  const hints = new Map<import('@zxing/library').DecodeHintType, unknown>([
    [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]],
  ]);
  return new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 120, delayBetweenScanSuccess: 500 });
}

type CamState = 'starting' | 'running' | 'denied' | 'nocamera' | 'insecure' | 'error';

/** Camera barcode scanner. The camera is requested only when this opens and released when it closes. */
export function ScannerSheet({ date, meal }: Ctx) {
  const ui = useUI();
  const video = useRef<HTMLVideoElement>(null);
  const controls = useRef<IScannerControls | null>(null);
  const done = useRef(false);
  const [cam, setCam] = useState<CamState>('starting');
  const [errMsg, setErrMsg] = useState('');
  const [torch, setTorch] = useState<boolean | null>(null);
  const [manual, setManual] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCam('insecure');
      return;
    }
    createReader()
      .then((reader) => cancelled ? Promise.reject(Object.assign(new Error('cancelled'), { name: 'Cancelled' })) : reader.decodeFromConstraints(
        { audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } },
        video.current!,
        (result) => {
          if (!result || done.current) return;
          done.current = true;
          navigator.vibrate?.(60);
          controls.current?.stop();
          ui.replace(<BarcodeLookupSheet code={result.getText()} date={date} meal={meal} />);
        },
      ))
      .then((c) => {
        if (cancelled) { c.stop(); return; }
        controls.current = c;
        setCam('running');
        if (c.switchTorch) setTorch(false);
      })
      .catch((e: Error) => {
        if (cancelled) return;
        if (e.name === 'NotAllowedError' || e.name === 'SecurityError') setCam('denied');
        else if (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') setCam('nocamera');
        else { setCam('error'); setErrMsg(e.message); }
      });
    return () => {
      cancelled = true;
      controls.current?.stop();
      controls.current = null;
      // Belt and braces: make sure no camera track is left running.
      const stream = video.current?.srcObject as MediaStream | null;
      stream?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submitManual = () => {
    const code = normaliseBarcode(manual);
    if (code.length < 6) return;
    done.current = true;
    controls.current?.stop();
    ui.replace(<BarcodeLookupSheet code={code} date={date} meal={meal} />);
  };

  const toggleTorch = async () => {
    if (!controls.current?.switchTorch || torch == null) return;
    try { await controls.current.switchTorch(!torch); setTorch(!torch); } catch { setTorch(null); }
  };

  return (
    <Sheet title="Scan barcode" full>
      <div className="stack">
        <div className="scanner-view">
          <video ref={video} muted playsInline autoPlay />
          {cam === 'running' && <div className="scan-frame"><div /></div>}
          {cam === 'starting' && <div className="scan-frame" style={{ background: '#000' }}><Spinner /></div>}
          {cam !== 'running' && cam !== 'starting' && (
            <div className="scan-frame" style={{ background: '#111', color: '#ddd', padding: 24, pointerEvents: 'auto' }}>
              <div style={{ all: 'unset', textAlign: 'center' }}>
                <CameraOff size={36} />
                <p style={{ marginTop: 10, fontWeight: 650 }}>
                  {cam === 'denied' && 'Camera permission was denied.'}
                  {cam === 'nocamera' && 'No camera was found on this device.'}
                  {cam === 'insecure' && 'The camera needs a secure (HTTPS) connection.'}
                  {cam === 'error' && 'The camera could not be started.'}
                </p>
                <p className="small" style={{ opacity: 0.75, marginTop: 6 }}>
                  {cam === 'denied' ? 'Allow camera access for this site in your browser settings, or type the barcode below.' : errMsg || 'You can type the barcode number below instead.'}
                </p>
              </div>
            </div>
          )}
          {torch != null && (
            <button className="icon-btn" style={{ position: 'absolute', right: 12, top: 12, background: 'rgba(0,0,0,.5)', color: torch ? 'var(--warn)' : '#fff' }} onClick={toggleTorch} aria-label="Toggle torch">
              <Flashlight size={20} />
            </button>
          )}
        </div>
        {cam === 'running' && <p className="center small muted">Point the camera at the barcode on the pack. It scans automatically.</p>}

        <div className="card tight">
          <div className="label row" style={{ marginBottom: 8 }}><Keyboard size={16} /> Enter barcode manually</div>
          <form className="row" onSubmit={(e) => { e.preventDefault(); submitManual(); }}>
            <input className="input num grow" inputMode="numeric" placeholder="e.g. 5000159484695" value={manual} onChange={(e) => setManual(e.target.value)} aria-label="Barcode number" />
            <button className="btn primary" type="submit" disabled={normaliseBarcode(manual).length < 6}><Search size={18} /></button>
          </form>
        </div>
      </div>
    </Sheet>
  );
}

type LookupState =
  | { s: 'loading'; msg: string }
  | { s: 'not_found' }
  | { s: 'offline' }
  | { s: 'error'; message: string };

/** Local cache first, then Open Food Facts. Never leaves the user stuck. */
export function BarcodeLookupSheet({ code: rawCode, date, meal }: Ctx & { code: string }) {
  const ui = useUI();
  const [state, setState] = useState<LookupState>({ s: 'loading', msg: 'Checking your saved foods…' });
  const [manual, setManual] = useState('');
  const raw = normaliseBarcode(rawCode);
  const code = raw.length === 8 && !isValidGtin(raw) ? expandUpcE(raw) ?? raw : raw;
  const validCode = isValidGtin(code) || isValidGtin(expandUpcE(raw) ?? '');

  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      const cached = (await repo.findFoodByBarcode(code)) ?? (expandUpcE(raw) ? await repo.findFoodByBarcode(expandUpcE(raw)!) : undefined);
      if (ctrl.signal.aborted) return;
      if (cached) {
        ui.replace(<PortionSheet mode="add" foodId={cached.id} date={date} meal={meal} />);
        return;
      }
      setState({ s: 'loading', msg: 'Looking up Open Food Facts…' });
      try {
        const r = await lookupBarcode(code, ctrl.signal);
        if (ctrl.signal.aborted) return;
        if (r.status === 'found') {
          const food = await repo.saveFood(r.draft);
          ui.replace(<PortionSheet mode="add" foodId={food.id} date={date} meal={meal} />);
        } else if (r.status === 'not_found') setState({ s: 'not_found' });
        else if (r.status === 'offline') setState({ s: 'offline' });
        else setState({ s: 'error', message: r.message });
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setState({ s: 'error', message: (e as Error).message });
      }
    })();
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  const rescan = () => ui.replace(<ScannerSheet date={date} meal={meal} />);
  const create = () => ui.replace(
    <FoodEditor initial={{ barcode: code }} onSaved={(f) => ui.replace(<PortionSheet mode="add" foodId={f.id} date={date} meal={meal} />)} />,
  );
  const tryManual = () => {
    const c = normaliseBarcode(manual);
    if (c.length >= 6) ui.replace(<BarcodeLookupSheet code={c} date={date} meal={meal} />);
  };

  return (
    <Sheet title="Barcode lookup">
      <div className="stack">
        <div className="center">
          <div className="faint small">Barcode</div>
          <div className="num bold" style={{ fontSize: '1.3rem', letterSpacing: '0.06em' }}>{code}</div>
          {!validCode && <div className="small warn-text">This number does not look like a valid retail barcode. Check the digits.</div>}
        </div>
        {state.s === 'loading' && <div className="col" style={{ alignItems: 'center', padding: 20 }}><Spinner /><span className="muted">{state.msg}</span></div>}
        {state.s === 'not_found' && <Notice kind="warn">This product isn't in Open Food Facts yet. You can add it yourself from the packaging, and it will be saved for next time.</Notice>}
        {state.s === 'offline' && <Notice kind="warn"><b>You're offline.</b> This product hasn't been scanned before, so it isn't saved on this device. Connect to the internet to look it up, or add it from the packaging.</Notice>}
        {state.s === 'error' && <Notice kind="err">{state.message}</Notice>}
        {state.s !== 'loading' && (
          <>
            <button className="btn primary lg block" onClick={create}><PlusCircle size={20} /> Add product from packaging</button>
            <div className="grid-2">
              <button className="btn ghost" onClick={rescan}><RotateCcw size={18} /> Scan again</button>
              {state.s === 'offline' || state.s === 'error'
                ? <button className="btn ghost" onClick={() => ui.replace(<BarcodeLookupSheet code={code} date={date} meal={meal} />)}><WifiOff size={18} /> Retry</button>
                : <span />}
            </div>
            <form className="row" onSubmit={(e) => { e.preventDefault(); tryManual(); }}>
              <input className="input num grow" inputMode="numeric" placeholder="Type a different barcode" value={manual} onChange={(e) => setManual(e.target.value)} aria-label="Barcode number" />
              <button className="btn" type="submit"><Search size={18} /></button>
            </form>
          </>
        )}
      </div>
    </Sheet>
  );
}
