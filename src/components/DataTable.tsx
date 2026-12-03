import React, { useState } from 'react';
import { PaginatedTable } from './TablePagination';
import { ChevronDown, ChevronUp, Eye, RotateCcw, Archive } from 'lucide-react';

interface Column<T> {
  header: string;
  accessorKey: keyof T | string;
  cell?: (item: T) => React.ReactNode;
  sortable?: boolean;
}

interface DataTableProps<T> {
  data: T[];
  columns: Column<T>[];
  searchPlaceholder?: string;
  onViewDetails?: (item: T) => void;
  onArchive?: (item: T) => void;
  onRestore?: (item: T) => void;
  idField: keyof T;
}

export function DataTable<T>({
  data,
  columns,
  onViewDetails,
  onArchive,
  onRestore,
  idField
}: DataTableProps<T>) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  // Sorting
  const sortedData = React.useMemo(() => {
    if (!sortKey) return data;
    
    return [...data].sort((a: any, b: any) => {
      let valA = a[sortKey];
      let valB = b[sortKey];

      if (typeof valA === 'string') {
        valA = valA.toLowerCase();
        valB = String(valB ?? '').toLowerCase();
      }

      if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
      if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });
  }, [data, sortKey, sortOrder]);


  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortOrder('asc');
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col justify-between shadow-sm">
      
      <PaginatedTable<T> resetKey={`${sortKey}-${sortOrder}`} data={sortedData}>
        {paginatedData => (

      <div className="overflow-x-auto w-full">
        <table className="min-w-full divide-y divide-slate-100">
          <thead className="bg-slate-50">
            <tr>
              {columns.map((col, idx) => (
                <th
                  key={idx}
                  onClick={() => col.sortable && handleSort(col.accessorKey as string)}
                  scope="col"
                  className={`px-4 py-3 text-left text-xs font-bold font-sans tracking-wider text-slate-500 uppercase select-none ${
                    col.sortable ? 'cursor-pointer hover:text-blue-600 transition-colors' : ''
                  }`}
                >
                  <div className="flex items-center gap-1">
                    {col.header}
                    {col.sortable && sortKey === col.accessorKey && (
                      sortOrder === 'asc' ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </div>
                </th>
              ))}
              {(onViewDetails || onArchive || onRestore) && (
                <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-slate-500 uppercase">
                  Acciones
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {paginatedData.length === 0 ? (
              <tr>
                <td colSpan={columns.length + (onViewDetails || onArchive || onRestore ? 1 : 0)} className="px-4 py-12 text-center text-xs text-slate-400 font-medium">
                  No se encontraron registros coincidentes con los filtros aplicados.
                </td>
              </tr>
            ) : (
              paginatedData.map((item: any, rowIdx) => (
                <tr key={(item[idField] as any) || rowIdx} className="hover:bg-slate-50/70 transition-colors">
                  {columns.map((col, colIdx) => {
                    const cellVal = col.cell ? col.cell(item) : (item as any)[col.accessorKey];
                    return (
                      <td key={colIdx} className="px-4 py-3 text-xs font-medium text-slate-700 whitespace-nowrap">
                        {cellVal !== undefined && cellVal !== null ? cellVal : <span className="text-slate-300">—</span>}
                      </td>
                    );
                  })}
                  
                  {/* Action Columns */}
                  {(onViewDetails || onArchive || onRestore) && (
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      {onViewDetails && (
                        <button
                          onClick={() => onViewDetails(item)}
                          title="Ver Ficha Detallada"
                          className="p-1 text-slate-400 hover:text-blue-600 hover:bg-slate-100 rounded transition-colors"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      )}
                      {onArchive && item.status !== 'ARCHIVED' && item.status !== 'ARCHIVADO' && (
                        <button
                          onClick={() => onArchive(item)}
                          title="Archivar Lote (Soft-Delete)"
                          className="p-1 text-slate-400 hover:text-orange-600 hover:bg-slate-100 rounded transition-colors"
                        >
                          <Archive className="w-4 h-4" />
                        </button>
                      )}
                      {onRestore && (item.status === 'ARCHIVED' || item.status === 'ARCHIVADO') && (
                        <button
                          onClick={() => onRestore(item)}
                          title="Restaurar de Archivo"
                          className="p-1 text-slate-400 hover:text-emerald-600 hover:bg-slate-100 rounded transition-colors"
                        >
                          <RotateCcw className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

        )}
      </PaginatedTable>

    </div>
  );
}
