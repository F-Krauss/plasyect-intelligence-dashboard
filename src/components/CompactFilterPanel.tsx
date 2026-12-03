import React from 'react';
import { ChevronDown, Filter, RotateCcw } from 'lucide-react';

interface CompactFilterPanelProps {
  id: string;
  expanded: boolean;
  onToggle: () => void;
  onClear: () => void;
  summary: string;
  status?: string;
  clearLabel?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export const CompactFilterPanel: React.FC<CompactFilterPanelProps> = ({
  id, expanded, onToggle, onClear, summary, status, clearLabel = 'Limpiar filtros', actions, children
}) => (
  <section aria-label="Filtros del módulo" className="min-w-0 rounded-lg border border-slate-800 bg-slate-950">
    <div className="flex min-h-11 flex-wrap items-center gap-2 px-3 py-1">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={id}
        aria-label={expanded ? 'Ocultar filtros' : 'Mostrar filtros'}
        onClick={onToggle}
        className="flex min-h-9 shrink-0 items-center gap-1.5 rounded text-xs font-semibold text-slate-300 hover:text-cyan-400 focus-visible:outline-2 focus-visible:outline-blue-600"
      >
        <Filter className="h-3.5 w-3.5 text-cyan-400" />
        Filtros
        <ChevronDown aria-hidden="true" className={`h-3.5 w-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`} />
      </button>
      <span className="min-w-0 flex-1 truncate text-xs text-slate-500" title={summary}>{summary}</span>
      {status && <span role="status" className="shrink-0 text-[10px] text-cyan-400">{status}</span>}
      <button
        type="button"
        onClick={onClear}
        aria-label={clearLabel}
        title={clearLabel}
        className="flex min-h-9 shrink-0 items-center gap-1.5 rounded px-2 text-xs text-slate-500 hover:bg-slate-900 hover:text-cyan-400 focus-visible:outline-2 focus-visible:outline-blue-600"
      >
        <RotateCcw className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">{clearLabel === 'Limpiar filtros' ? 'Limpiar' : 'Restablecer'}</span>
      </button>
      {actions}
      <div data-module-export-actions className="flex shrink-0 items-center gap-1 print:hidden" />
    </div>
    <div id={id} hidden={!expanded} className={expanded ? 'border-t border-slate-800 p-3 sm:p-4' : undefined}>
      {children}
    </div>
  </section>
);
