import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Monitor, X } from 'lucide-react';
import { dashboardApi, type ErpOperationalResponse } from '../api/dashboardApi';
import { useDashboard } from '../context/DashboardContext';
import { dateInPlantTz } from '../utils/calendar';
import { areaDaySchedule, areaProductionProgress, producedToday, PRODUCTION_AREAS } from '../utils/areaProduction';
import type { ExecutiveGoalsResponse } from '../utils/executiveProduction';
import type { PermissionKey } from '../types';
import './AreaProjection.css';

type Area = keyof typeof PRODUCTION_AREAS;
type ProjectionData = Pick<ErpOperationalResponse, 'meta' | 'productionHourly' | 'areaStock'>;
const number = (value: number) => value.toLocaleString('es-MX', { maximumFractionDigits: 1 });
const percent = (value: number | null) => value === null ? '—' : `${number(value)}%`;

/** Only this chosen area's data is requested from the permission-checked endpoint. */
function ProjectionScreen({ area, onClose }: { area: Area; onClose: () => void }) {
  const { turns, can } = useDashboard();
  const [now, setNow] = useState(() => new Date());
  const [data, setData] = useState<ProjectionData | null>(null);
  const [goals, setGoals] = useState<ExecutiveGoalsResponse | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const today = dateInPlantTz(now);
  const authorized = can(`produccion_area.project_${area}` as PermissionKey);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'Tab') {
        const dialog = closeRef.current?.closest('[role="dialog"]');
        const focusable = [...(dialog?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled)') ?? [])];
        const first = focusable[0], last = focusable.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener('keydown', keyboard);
    return () => { document.body.style.overflow = overflow; document.removeEventListener('keydown', keyboard); previous?.focus(); };
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    let pending = false;
    const load = async () => {
      if (pending || !authorized) return;
      pending = true;
      try {
        const [nextData, nextGoals] = await Promise.all([dashboardApi.areaProjection(area), dashboardApi.executiveGoals(today, today)]);
        if (!cancelled) { setData(nextData); setGoals(nextGoals); setError(''); }
      } catch { if (!cancelled) setError('No se pudo actualizar la pantalla. Los indicadores están pendientes de una consulta válida.'); }
      finally { pending = false; if (!cancelled) setLoading(false); }
    };
    setLoading(true);
    void load();
    const timer = window.setInterval(() => { setNow(new Date()); void load(); }, 60_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [area, today, reload, authorized]);

  const daily = goals?.days.find(day => day.fecha === today);
  const goal = !daily ? null : area === 'inyeccion' || area === 'banda' ? daily[area] : daily.areas?.[area] ?? null;
  const schedule = areaDaySchedule(area, turns, now);
  const ready = authorized && !loading && !error && data?.meta.fechaInicio === today;
  const actual = ready ? producedToday(data.productionHourly, area, now) : 0;
  const isFinishedGoodsArea = area === 'almacen_pt';
  const pairsInStage = ready && isFinishedGoodsArea ? data.areaStock?.[0]?.pairs : undefined;
  const progress = areaProductionProgress(actual, ready ? goal : null, schedule.fraction);
  const syncTime = data?.meta.lastSync ? new Date(data.meta.lastSync) : null;
  const stale = !syncTime || !Number.isFinite(syncTime.getTime()) || now.getTime() - syncTime.getTime() > 10 * 60_000;
  const tone = !ready || stale ? 'neutral' : progress.tone;
  const timestamp = new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const openEditor = () => { setDraft(goal === null ? '' : String(goal)); setEditing(true); };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!goals || saving || loading) return;
    setSaving(true);
    try {
      const value = Number(draft);
      const body = { inyeccion: daily?.inyeccion ?? goals.defaults.inyeccion, banda: daily?.banda ?? goals.defaults.banda, version: daily?.version ?? 0,
        ...(area === 'inyeccion' || area === 'banda' ? { [area]: value } : { areas: { [area]: value } }) };
      const saved = await dashboardApi.saveExecutiveGoal(today, body);
      setGoals(current => current && { ...current, days: [saved] }); setEditing(false); setReload(value => value + 1);
    } catch { setError('No se guardó la meta. Recarga para revisar los valores actuales antes de volver a guardar.'); }
    finally { setSaving(false); }
  };

  return createPortal(
    <div className="area-projection" role="dialog" aria-modal="true" aria-labelledby="projection-title" data-tone={tone}>
      <header className="projection-header">
        <div className="projection-brand"><strong>PLASYECT</strong><span>INTELLIGENCE DASHBOARD</span></div>
        <span className="projection-section">Producción por área</span>
        <time>{timestamp.format(now)}</time>
        <button ref={closeRef} className="projection-close" onClick={onClose} aria-label="Cerrar proyección"><X size={22} /></button>
      </header>
      <main className="projection-main">
        <div className="projection-heading">
          <div className="projection-area"><h1 id="projection-title">{PRODUCTION_AREAS[area]}</h1><span>Jornada {schedule.label}</span></div>
          <div className="projection-goal"><span>META DEL DÍA</span><div><strong>{ready && goal !== null ? number(goal) : '—'}</strong> <span>pares</span></div></div>
        </div>
        {!authorized ? <p role="alert">Tu cuenta ya no tiene permiso para proyectar esta área.</p>
          : error ? <div role="alert" className="projection-notice">{error} <button onClick={() => setReload(value => value + 1)}>Reintentar</button></div>
          : loading ? <p role="status" className="projection-notice">Cargando producción y meta del día…</p>
          : goal === null || goal === 0 || stale ? <div className="projection-notice" role="status">{goal === null ? 'Falta fijar la meta de hoy para esta área.' : goal === 0 ? 'Día sin meta de producción.' : 'Sincronización atrasada o sin corte disponible; semáforo pendiente.'}</div> : null}
        <div className="projection-metrics">
          <div><span>PARES PRODUCIDOS</span><strong>{ready ? number(actual) : '—'}</strong><small>pares</small></div>
          <div className="projection-production"><span>PRODUCCIÓN</span><strong>{percent(progress.productionPercent)}</strong><small>{tone === 'green' ? 'En ritmo' : tone === 'amber' ? 'Atención' : tone === 'red' ? 'Por debajo del ritmo' : 'Sin evaluación'}</small></div>
          <div><span>AVANCE DEL DÍA</span><strong>{percent(progress.dayPercent)}</strong><small>{number(schedule.elapsedMinutes / 60)} de {number(schedule.totalMinutes / 60)} horas</small></div>
        </div>
        <div className="projection-comparison">
          <p>Producción frente al avance de la jornada</p>
          <div className="projection-track" role="progressbar" aria-label="Producción frente a la meta diaria" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.productionPercent === null ? undefined : Math.min(100, progress.productionPercent)} aria-valuetext={percent(progress.productionPercent)}>
            <div className="projection-fill" style={{ width: `${Math.min(100, progress.productionPercent ?? 0)}%` }} />
            {progress.dayPercent !== null && <div className="projection-marker" style={{ left: `${Math.min(99.5, progress.dayPercent)}%` }}><span>Jornada {percent(progress.dayPercent)}</span></div>}
          </div>
          <div className="projection-bar-labels"><span>Producción {percent(progress.productionPercent)}</span><span>{progress.points === null ? 'Sin meta para comparar' : `${progress.points >= 0 ? '+' : ''}${number(progress.points)} puntos frente al avance del día`}</span></div>
        </div>
      </main>
      <footer className="projection-footer">
        <div>
          <strong>{isFinishedGoodsArea ? 'Pares dentro de la etapa' : 'Cantidad de pares'}: {isFinishedGoodsArea
            ? (pairsInStage === undefined ? '—' : number(pairsInStage))
            : (ready ? number(actual) : '—')}</strong>
          <span>{isFinishedGoodsArea ? 'Existencias actuales en BigZap' : `Producidos por escaneo hoy · ${PRODUCTION_AREAS[area]}`}</span>
        </div>
        <div><span>Corte BigZap: {syncTime && Number.isFinite(syncTime.getTime()) ? timestamp.format(syncTime) : 'No disponible'}</span><small>Actualización cada minuto · Verde ≥100% del ritmo; amarillo ≥80%; rojo &lt;80%</small></div>
        {can('configuracion.manage_goals') && <button onClick={openEditor} disabled={!goals || loading || saving}>Editar meta de hoy</button>}
      </footer>
      {editing && <form className="projection-editor" onSubmit={save}><label>Meta de hoy · {PRODUCTION_AREAS[area]}<input autoFocus type="number" min="0" max="10000000" step="1" required value={draft} onChange={event => setDraft(event.target.value)} /></label><p>Se comparte con las metas diarias del portal.</p><button type="submit" disabled={saving || !ready}>{saving ? 'Guardando…' : 'Guardar meta'}</button><button type="button" onClick={() => setEditing(false)} disabled={saving}>Cancelar</button></form>}
    </div>, document.body
  );
}

export function AreaProjection() {
  const { can } = useDashboard();
  const [choosing, setChoosing] = useState(false);
  const [area, setArea] = useState<Area | ''>('');
  const [available, setAvailable] = useState<Area[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const close = React.useCallback(() => { setArea(''); requestAnimationFrame(() => trigger.current?.focus()); }, []);
  useEffect(() => {
    if (!choosing) return;
    let cancelled = false;
    setLoading(true); setError('');
    dashboardApi.projectionAreas().then(areas => { if (!cancelled) setAvailable(areas.filter(a => Object.hasOwn(PRODUCTION_AREAS, a)) as Area[]); })
      .catch(() => { if (!cancelled) setError('No se pudieron consultar las áreas permitidas.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [choosing]);
  const allowed = available.filter(value => can(`produccion_area.project_${value}` as PermissionKey));
  return <div className="relative" data-module-actions>
    <button ref={trigger} type="button" onClick={() => setChoosing(value => !value)} aria-expanded={choosing} aria-controls="projection-areas" className="inline-flex items-center gap-2 rounded-lg border border-indigo-500/50 bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-400"><Monitor size={18} />Proyectar</button>
    {choosing && <div id="projection-areas" className="absolute right-0 top-full z-40 mt-2 w-64 max-w-[85vw] rounded-xl border border-slate-700 bg-slate-950 p-3 shadow-2xl"><p className="mb-2 text-xs font-bold text-slate-300">Selecciona el área a proyectar</p>{loading ? <p role="status" className="text-xs text-slate-400">Consultando permisos…</p> : error ? <p role="alert" className="text-xs text-rose-400">{error}</p> : allowed.length ? allowed.map(value => <button key={value} type="button" onClick={() => { setArea(value); setChoosing(false); }} className="block w-full rounded-lg px-3 py-2 text-left text-sm text-slate-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-indigo-400">{PRODUCTION_AREAS[value]}</button>) : <p className="text-xs text-slate-400">No tienes áreas habilitadas para proyectar. Solicita el permiso de proyección al administrador.</p>}<button type="button" className="mt-2 text-xs text-slate-400 underline" onClick={() => { setChoosing(false); trigger.current?.focus(); }}>Cerrar selector</button></div>}
    {area && <ProjectionScreen area={area} onClose={close} />}
  </div>;
}
