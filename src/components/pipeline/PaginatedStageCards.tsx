import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTablePagination } from '../TablePagination';
import { Batch } from '../../types';

export const LOTE_PAGE_SIZE = 25;

export function PaginatedStageCards({ batches, stageName, resetKey, children }: {
  batches: Batch[];
  stageName: string;
  resetKey: string;
  children: (rows: Batch[]) => React.ReactNode;
}) {
  const { page, setPage, rows } = useTablePagination(batches, resetKey, LOTE_PAGE_SIZE);
  const listRef = useRef<HTMLDivElement>(null);
  const pages = Math.max(1, Math.ceil(batches.length / LOTE_PAGE_SIZE));
  const changePage = (next: number) => {
    setPage(next);
    listRef.current?.scrollTo({ top: 0 });
  };

  return <>
    <div ref={listRef} className="flex-1 overflow-y-auto space-y-3 pr-1 py-1 scrollbar-thin">
      {children(rows)}
    </div>
    <nav aria-label={`Paginación de lotes: ${stageName}`} className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-800 pt-2 mt-2 text-[10px] text-slate-400">
      <span role="status">{batches.length ? (page - 1) * LOTE_PAGE_SIZE + 1 : 0}–{Math.min(page * LOTE_PAGE_SIZE, batches.length)} de {batches.length.toLocaleString('es-MX')} lotes</span>
      <div className="flex items-center gap-1">
        <button type="button" aria-label={`Lotes anteriores en ${stageName}`} disabled={page === 1} onClick={() => changePage(page - 1)} className="p-2 rounded border border-slate-800 hover:bg-slate-900 disabled:opacity-40"><ChevronLeft className="h-3.5 w-3.5" /></button>
        <span>{page}/{pages}</span>
        <button type="button" aria-label={`Lotes siguientes en ${stageName}`} disabled={page === pages} onClick={() => changePage(page + 1)} className="p-2 rounded border border-slate-800 hover:bg-slate-900 disabled:opacity-40"><ChevronRight className="h-3.5 w-3.5" /></button>
      </div>
    </nav>
  </>;
}
