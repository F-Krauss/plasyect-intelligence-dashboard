import React, { useEffect, useMemo, useState } from 'react';
import { ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { backendEnabled, dashboardApi, type HourlyProductionRow } from '../api/dashboardApi';
import { useDashboard } from '../context/DashboardContext';
import { todayPlantDate } from '../utils/calendar';
import { EXECUTIVE_AREAS, EXECUTIVE_AREA_LABELS, executivePercent, summarizeExecutiveProduction, type ExecutiveGoalsResponse } from '../utils/executiveProduction';
import { PaginatedTable } from './TablePagination';

const number = (value: number) => value.toLocaleString('es-MX', { maximumFractionDigits: 0 });
const percent = (value: number | null) => value === null ? '—' : `${value.toLocaleString('es-MX', { maximumFractionDigits: 1 })}%`;
const inputClass = 'w-full min-w-0 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus-visible:outline-2 focus-visible:outline-cyan-500';
const buttonClass = 'rounded border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-cyan-500';

interface Props {
  start: string;
  end: string;
  production: HourlyProductionRow[];
  productionLoading: boolean;
  productionError: boolean;
  filtered: boolean;
}

export function ExecutiveProduction({ start, end, production, productionLoading, productionError, filtered }: Props) {
  const { can } = useDashboard();
  const canEdit = can('configuracion.manage_goals');
  const [goals, setGoals] = useState<ExecutiveGoalsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [editorOpen, setEditorOpen] = useState(false);
  const [date, setDate] = useState(end);
  const [draft, setDraft] = useState({ inyeccion: '', banda: '' });
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [saveError, setSaveError] = useState('');
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    (backendEnabled ? dashboardApi.executiveGoals(start, end) : Promise.reject(new Error('Backend no disponible')))
      .then(data => { if (!cancelled) setGoals(data); })
      .catch(() => { if (!cancelled) setError('No se pudieron cargar las metas diarias. Reintenta para consultar o guardar metas.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [start, end, reload]);

  const summary = useMemo(() => goals ? summarizeExecutiveProduction(start, end, production, goals, now) : null, [start, end, production, goals, now]);
  const selectedGoal = goals?.days.find(day => day.fecha === date);
  useEffect(() => {
    if (!goals) return;
    setDraft({ inyeccion: String(selectedGoal?.inyeccion ?? goals.defaults.inyeccion), banda: String(selectedGoal?.banda ?? goals.defaults.banda) });
  }, [date, goals, selectedGoal]);

  const changeDate = (fecha: string) => {
    setDate(fecha);
    if (goals) {
      const goal = goals.days.find(day => day.fecha === fecha);
      setDraft({ inyeccion: String(goal?.inyeccion ?? goals.defaults.inyeccion), banda: String(goal?.banda ?? goals.defaults.banda) });
    }
    setFeedback('');
    setSaveError('');
  };
  const openEditor = (fecha: string) => {
    changeDate(fecha);
    setEditorOpen(true);
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!goals || loading || saving) return;
    setSaving(true);
    setSaveError('');
    setFeedback('');
    try {
      const saved = await dashboardApi.saveExecutiveGoal(date, {
        inyeccion: Number(draft.inyeccion), banda: Number(draft.banda), version: selectedGoal?.version ?? 0
      });
      setGoals(current => current && ({ ...current, days: [...current.days.filter(day => day.fecha !== saved.fecha), saved] }));
      setFeedback(`Metas del ${saved.fecha} guardadas y compartidas con el portal.`);
    } catch (err) {
      const conflict = err instanceof Error && err.message.includes('409');
      setSaveError(conflict ? 'Otra sesión modificó las metas. Se recargaron los valores; revisa y vuelve a guardar.' : 'No se guardaron las metas. Revisa tu conexión o tus permisos y vuelve a intentar.');
      if (conflict) setReload(value => value + 1);
    } finally { setSaving(false); }
  };
  const unavailable = loading || productionLoading || productionError || Boolean(error);
  const goalsUnavailable = loading || Boolean(error) || !goals;
  const today = todayPlantDate();

  return (
    <section aria-label="Producción ejecutiva de Inyección y Banda" className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xs font-black font-mono uppercase tracking-wider text-slate-300">Acumulado {start === end ? 'del día' : 'del período'} · Inyección y Banda</h2>
          <p className="mt-1 text-[11px] text-slate-500">Salidas registradas por área · Metas diarias de planta{filtered ? ' · Producción filtrada por modelo / turno' : ''}</p>
        </div>
        {canEdit && <button type="button" className={buttonClass} aria-expanded={editorOpen} aria-controls="executive-goal-editor" onClick={() => editorOpen ? setEditorOpen(false) : openEditor(end)} disabled={saving}>{editorOpen ? 'Cerrar metas' : 'Editar metas diarias'}</button>}
      </div>
      {error && <div role="alert" className="rounded border border-rose-800 bg-rose-950/20 p-3 text-xs text-rose-400">{error} <button type="button" className="underline" onClick={() => setReload(value => value + 1)}>Reintentar</button></div>}
      {productionError && <p role="alert" className="text-xs text-rose-400">No se pudo cargar la producción. Cambia el período para volver a consultar.</p>}
      {editorOpen && canEdit && (
        <form id="executive-goal-editor" onSubmit={save} className="rounded-lg border border-slate-700 bg-slate-900 p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1 text-xs text-slate-400">Fecha de las metas<input aria-label="Fecha de las metas" type="date" min={start} max={end} value={date} onChange={event => changeDate(event.target.value)} className={inputClass} disabled={saving || goalsUnavailable} required /></label>
            {EXECUTIVE_AREAS.map(area => <label key={area} className="space-y-1 text-xs text-slate-400">Meta {EXECUTIVE_AREA_LABELS[area]} (pares)<input aria-label={`Meta ${EXECUTIVE_AREA_LABELS[area]} (pares)`} type="number" min="0" max="10000000" step="1" value={draft[area]} onChange={event => { setDraft(current => ({ ...current, [area]: event.target.value })); setFeedback(''); }} className={inputClass} disabled={saving || goalsUnavailable} required /></label>)}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-slate-500">Cada fecha conserva sus metas. Base: {number(goals?.defaults.inyeccion ?? 3300)} pares por área; 0 indica día sin meta.</p>
            <button type="submit" className={`${buttonClass} bg-cyan-600 text-white`} disabled={saving || goalsUnavailable || !date || date < start || date > end}>{saving ? 'Guardando…' : 'Guardar metas'}</button>
          </div>
          {selectedGoal?.updatedAt && <p className="text-[11px] text-slate-500">Último cambio: {new Date(selectedGoal.updatedAt).toLocaleString('es-MX', { timeZone: 'America/Mexico_City' })}</p>}
          {feedback && <p role="status" className="text-xs text-emerald-400">{feedback}</p>}
          {saveError && <p role="alert" className="text-xs text-rose-400">{saveError}</p>}
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3" aria-busy={unavailable}>
        {EXECUTIVE_AREAS.map(area => {
          const total = summary?.totals[area];
          const label = EXECUTIVE_AREA_LABELS[area];
          const color = area === 'inyeccion' ? 'text-cyan-400' : 'text-indigo-400';
          return <React.Fragment key={area}>
            <div data-testid={`accumulated-${area}`} className="rounded-lg border border-slate-800 bg-slate-900 p-4">
              <h3 className="text-[10px] font-bold font-mono uppercase text-slate-500">Acumulado {label}</h3>
              <p className={`mt-2 text-2xl font-black font-mono ${color}`}>{unavailable || !total ? '—' : number(total.actual)} <span className="text-xs font-normal text-slate-500">pares</span></p>
              <p className="mt-2 text-[11px] text-slate-400">Meta {start === end ? 'diaria' : 'del período'}: {goalsUnavailable || !total ? '—' : number(total.goal)} · Cumplimiento: {unavailable || !total ? '—' : percent(total.compliance)}</p>
            </div>
            <div data-testid={`progress-${area}`} className="rounded-lg border border-slate-800 bg-slate-900 p-4">
              <h3 className="text-[10px] font-bold font-mono uppercase text-slate-500">Avance acumulado {label}</h3>
              <p className={`mt-2 text-2xl font-black font-mono ${color}`}>{unavailable || !total ? '—' : percent(total.progress)}</p>
              <div className="mt-2 h-1.5 overflow-hidden rounded bg-slate-800"><div className={area === 'inyeccion' ? 'h-full bg-cyan-500' : 'h-full bg-indigo-500'} style={{ width: `${unavailable ? 0 : Math.min(100, total?.progress ?? 0)}%` }} /></div>
              <p className="mt-2 text-[11px] text-slate-400">Esperado al corte: {unavailable || !total ? '—' : number(total.expected)} pares</p>
            </div>
          </React.Fragment>;
        })}
      </div>

      {start !== end && summary && !goalsUnavailable && (
        <div className="min-w-0 rounded-lg border border-slate-800 bg-slate-900 overflow-hidden" aria-busy={productionLoading}>
          <h3 className="p-4 text-xs font-bold font-mono uppercase text-slate-300">Metas y cumplimiento por día</h3>
          <PaginatedTable data={summary.daily}>
            {days => <table className="w-full min-w-[760px] text-xs text-left">
              <caption className="sr-only">Producción, metas y cumplimiento diario por Inyección y Banda</caption>
              <thead className="text-slate-400 bg-slate-950"><tr><th scope="col" className="p-3">Fecha</th>{EXECUTIVE_AREAS.map(area => <th scope="colgroup" colSpan={3} key={area} className="p-3 text-center">{EXECUTIVE_AREA_LABELS[area]}</th>)}<th scope="col" className="p-3">Metas</th>{canEdit && <th scope="col" className="p-3">Acción</th>}</tr>
                <tr><th /><th className="p-2 text-right" scope="col">Acumulado</th><th className="p-2 text-right" scope="col">Meta</th><th className="p-2 text-right" scope="col">Cumplimiento</th><th className="p-2 text-right" scope="col">Acumulado</th><th className="p-2 text-right" scope="col">Meta</th><th className="p-2 text-right" scope="col">Cumplimiento</th><th />{canEdit && <th />}</tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {days.map(day => <tr key={day.fecha} data-date={day.fecha}>
                  <th scope="row" className="p-3 font-mono whitespace-nowrap text-slate-300">{day.fecha}</th>
                  {EXECUTIVE_AREAS.map(area => <React.Fragment key={area}><td className="p-2 text-right font-mono text-slate-300">{productionLoading || productionError ? '—' : number(day.actual[area])}</td><td className="p-2 text-right font-mono text-slate-400">{number(day.goal[area])}</td><td className="p-2 text-right font-mono text-cyan-400">{productionLoading || productionError || day.fecha > today ? '—' : percent(executivePercent(day.actual[area], day.goal[area]))}</td></React.Fragment>)}
                  <td className="p-3 text-slate-500">{day.goal.version ? 'Guardadas' : 'Base'}{day.fecha > today ? ' · Por iniciar' : ''}</td>
                  {canEdit && <td className="p-2"><button type="button" aria-label={`Editar metas del ${day.fecha}`} className={buttonClass} disabled={saving} onClick={() => { openEditor(day.fecha); requestAnimationFrame(() => document.getElementById('executive-goal-editor')?.scrollIntoView({ block: 'center', behavior: 'smooth' })); }}>Editar</button></td>}
                </tr>)}
              </tbody>
              <tfoot className="border-t border-slate-700 text-slate-300"><tr><th className="p-3">Total del rango</th>{EXECUTIVE_AREAS.map(area => <React.Fragment key={area}><td className="p-2 text-right font-mono">{unavailable ? '—' : number(summary.totals[area].actual)}</td><td className="p-2 text-right font-mono">{number(summary.totals[area].goal)}</td><td className="p-2 text-right font-mono">{unavailable ? '—' : percent(summary.totals[area].compliance)}</td></React.Fragment>)}<td />{canEdit && <td />}</tr></tfoot>
            </table>}
          </PaginatedTable>
        </div>
      )}
      <div className="rounded-lg border border-slate-800 bg-slate-900 p-4 min-w-0">
        <h3 className="text-xs font-bold font-mono uppercase text-slate-300">Producción horaria · Inyección y Banda</h3>
        {!summary || unavailable ? <p className="py-16 text-center text-xs text-slate-500">{loading || productionLoading ? 'Cargando producción y metas…' : 'Producción y metas no disponibles.'}</p> : <div className="h-[280px] w-full mt-3 min-w-0">
          <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 400, height: 280 }}>
            <ComposedChart data={summary.hourly} margin={{ left: 0, right: 8, bottom: 0, top: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} />
              <XAxis dataKey="hora" tick={{ fontSize: 10, fill: '#94a3b8' }} tickFormatter={value => `${String(value).slice(0, 2)}h`} minTickGap={15} />
              <YAxis width={45} tick={{ fontSize: 10, fill: '#94a3b8' }} />
              <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #475569', color: '#e2e8f0', fontSize: 11 }} formatter={(value: number) => `${number(value)} pares`} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="inyeccion" name="Inyección" fill="#06b6d4" isAnimationActive={false} />
              <Bar dataKey="banda" name="Banda" fill="#818cf8" isAnimationActive={false} />
              <Line dataKey="metaInyeccion" name="Meta Inyección" stroke="#0891b2" strokeDasharray="4 4" dot={false} isAnimationActive={false} />
              <Line dataKey="metaBanda" name="Meta Banda" stroke="#6366f1" strokeDasharray="2 4" dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>}
      </div>
    </section>
  );
}
