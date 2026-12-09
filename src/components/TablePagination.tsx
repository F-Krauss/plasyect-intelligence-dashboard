import React, { useEffect, useRef, useState } from 'react';

import { flushSync } from 'react-dom';

export const TABLE_PAGE_SIZE = 50;

interface TablePaginationProps {
  total: number;
  page: number;
  onPageChange: (page: number) => void;
  position: 'superior' | 'inferior';
  pageSize?: number;
}

export function TablePagination({ total, page, onPageChange, position, pageSize = TABLE_PAGE_SIZE }: TablePaginationProps) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);
  const buttonClass = 'px-3 py-2 rounded border border-slate-800 bg-white text-slate-400 text-xs font-semibold hover:bg-slate-850 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-blue-600';

  return (
    <nav aria-label={`Paginación ${position} de tabla`} className="flex flex-wrap items-center justify-between gap-3 px-3 py-3 bg-slate-900 text-slate-400 border-y border-slate-800">
      <span role="status" className="text-xs font-mono">
        Mostrando {first.toLocaleString('es-MX')}–{last.toLocaleString('es-MX')} de {total.toLocaleString('es-MX')} registros
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={buttonClass} disabled={page === 1} onClick={() => onPageChange(page - 1)}>Anterior</button>
        <label className="flex items-center gap-2 text-xs">
          Página
          <select aria-label={`Página de tabla (${position})`} className="rounded border border-slate-800 bg-white p-2 text-slate-300 focus-visible:outline-2 focus-visible:outline-blue-600" value={page} onChange={event => onPageChange(Number(event.target.value))}>
            {Array.from({ length: pages }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}
          </select>
          de {pages.toLocaleString('es-MX')}
        </label>
        <button type="button" className={buttonClass} disabled={page === pages} onClick={() => onPageChange(page + 1)}>Siguiente</button>
      </div>
    </nav>
  );
}

export function useTablePagination<T>(data: T[], resetKey?: string, pageSize = TABLE_PAGE_SIZE) {
  const [selection, setSelection] = useState({ page: 1, total: data.length, resetKey });
  // A changed result count (for example after filtering) starts a fresh listing.
  const page = selection.total === data.length && selection.resetKey === resetKey ? Math.min(selection.page, Math.max(1, Math.ceil(data.length / pageSize))) : 1;
  if (selection.total !== data.length || selection.resetKey !== resetKey) setSelection({ page: 1, total: data.length, resetKey });
  const setPage = (nextPage: number) => setSelection({ page: nextPage, total: data.length, resetKey });
  return { page, setPage, rows: data.slice((page - 1) * pageSize, page * pageSize) };
}

export function PaginatedTable<T>({ data, children, resetKey, pageSize = TABLE_PAGE_SIZE, horizontalScroll = true }: {
  data: T[];
  children: (rows: NoInfer<T>[], exporting: boolean) => React.ReactNode;
  resetKey?: string;
  pageSize?: number;
  horizontalScroll?: boolean;
}) {
  const { page, setPage, rows } = useTablePagination(data, resetKey, pageSize);
  const [exporting, setExporting] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = rootRef.current;
    const prepareExport = (event: Event) => {
      flushSync(() => setExporting((event as CustomEvent<boolean>).detail));
    };
    root?.addEventListener('table-export', prepareExport);
    return () => root?.removeEventListener('table-export', prepareExport);
  }, []);
  const content = children(exporting ? data : rows, exporting);
  return (
    <div ref={rootRef} data-paginated-table className="min-w-0 w-full">
      <TablePagination total={data.length} page={page} onPageChange={setPage} position="superior" pageSize={pageSize} />
      {horizontalScroll ? <div className="overflow-x-auto w-full">{content}</div> : content}
      <TablePagination total={data.length} page={page} onPageChange={setPage} position="inferior" pageSize={pageSize} />
    </div>
  );
}
