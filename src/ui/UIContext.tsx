import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';

// A small UI service: a stack of sheets (integrated with the browser/Android back button),
// toasts, and promise-based confirmation dialogs.

interface ToastOpts { kind?: 'ok' | 'error'; action?: { label: string; run: () => void }; duration?: number }
interface ConfirmOpts { title: string; message?: ReactNode; confirmLabel?: string; cancelLabel?: string; danger?: boolean }

interface UIApi {
  push: (node: ReactNode) => void;
  /** Swap the top sheet for another without touching history (e.g. scanner → product). */
  replace: (node: ReactNode) => void;
  /** Close the top sheet (or the top n sheets). */
  pop: (n?: number) => void;
  /** Close every open sheet. */
  closeAll: () => void;
  depth: number;
  toast: (msg: string, opts?: ToastOpts) => void;
  confirm: (opts: ConfirmOpts) => Promise<boolean>;
}

const Ctx = createContext<UIApi | null>(null);
export const useUI = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useUI outside provider');
  return c;
};

/** Each sheet gets its own depth so it can close itself. */
const SheetDepthCtx = createContext(0);
export const useSheetDepth = () => useContext(SheetDepthCtx);

interface Toast extends ToastOpts { id: number; msg: string }

export function UIProvider({ children }: { children: ReactNode }) {
  const [stack, setStack] = useState<{ key: number; node: ReactNode }[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dialog, setDialog] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const keyRef = useRef(0);
  const depthRef = useRef(0);
  depthRef.current = stack.length;

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const d = typeof e.state?.sheetDepth === 'number' ? e.state.sheetDepth : 0;
      setStack((s) => (s.length > d ? s.slice(0, d) : s));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    document.body.style.overflow = stack.length ? 'hidden' : '';
  }, [stack.length]);

  const push = useCallback((node: ReactNode) => {
    const depth = depthRef.current + 1;
    depthRef.current = depth;
    history.pushState({ sheetDepth: depth }, '');
    setStack((s) => [...s, { key: ++keyRef.current, node }]);
  }, []);

  const replace = useCallback((node: ReactNode) => {
    setStack((s) => (s.length ? [...s.slice(0, -1), { key: ++keyRef.current, node }] : s));
  }, []);

  const pop = useCallback((n = 1) => {
    const k = Math.min(n, depthRef.current);
    if (k > 0) history.go(-k);
  }, []);

  const closeAll = useCallback(() => {
    const n = depthRef.current;
    if (n > 0) history.go(-n);
  }, []);

  const toast = useCallback((msg: string, opts: ToastOpts = {}) => {
    const id = ++keyRef.current;
    setToasts((t) => [...t.slice(-2), { id, msg, ...opts }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), opts.duration ?? (opts.action ? 5000 : 2600));
  }, []);

  const confirm = useCallback((opts: ConfirmOpts) => new Promise<boolean>((resolve) => setDialog({ ...opts, resolve })), []);

  const api = useMemo<UIApi>(() => ({ push, replace, pop, closeAll, depth: stack.length, toast, confirm }), [push, replace, pop, closeAll, stack.length, toast, confirm]);

  const finish = (v: boolean) => { dialog?.resolve(v); setDialog(null); };

  return (
    <Ctx.Provider value={api}>
      {children}
      {stack.map((s, i) => (
        <SheetDepthCtx.Provider key={s.key} value={i + 1}>
          <div style={{ display: i === stack.length - 1 ? undefined : 'none' }}>{s.node}</div>
        </SheetDepthCtx.Provider>
      ))}
      {dialog && (
        <div className="overlay dialog-overlay" onClick={() => finish(false)}>
          <div className="sheet dialog" role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-body" style={{ paddingTop: 20 }}>
              <h2 style={{ marginBottom: 8 }}>{dialog.title}</h2>
              {dialog.message && <div className="muted">{dialog.message}</div>}
            </div>
            <div className="sheet-foot">
              <button className="btn ghost grow" onClick={() => finish(false)}>{dialog.cancelLabel ?? 'Cancel'}</button>
              <button className={`btn grow ${dialog.danger ? 'danger' : 'primary'}`} onClick={() => finish(true)} autoFocus>
                {dialog.confirmLabel ?? 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind === 'error' ? 'error' : ''}`}>
            {t.kind === 'error' ? <AlertTriangle size={18} color="var(--danger)" /> : <CheckCircle2 size={18} color="var(--teal)" />}
            <span>{t.msg}</span>
            {t.action && (
              <button className="act" onClick={() => { t.action!.run(); setToasts((x) => x.filter((y) => y.id !== t.id)); }}>
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

/** Bottom sheet on phones, centred dialog on larger screens. */
export function Sheet({ title, children, footer, full, onBack, headerExtra }: {
  title: ReactNode; children: ReactNode; footer?: ReactNode; full?: boolean; onBack?: () => void; headerExtra?: ReactNode;
}) {
  const { pop } = useUI();
  return (
    <div className="overlay" onClick={() => pop()}>
      <div className={`sheet ${full ? 'full' : ''}`} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2>{title}</h2>
          {headerExtra}
          <button className="icon-btn plain" onClick={onBack ?? (() => pop())} aria-label="Close"><X size={22} /></button>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </div>
  );
}
