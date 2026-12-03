import React, { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileDown, FileSpreadsheet } from 'lucide-react';
import type { PermissionKey } from '../../types';
import { useDashboard } from '../../context/DashboardContext';
import { exportModuleAsPdf, exportModuleAsXlsx } from '../../utils/moduleExport';

interface ModuleExportActionsProps {
  moduleId: string;
  moduleName: string;
  rootId: string;
}

export const ModuleExportActions: React.FC<ModuleExportActionsProps> = ({
  moduleId,
  moduleName,
  rootId
}) => {
  const { currentTenant, addAuditLog, can } = useDashboard();
  const [busyFormat, setBusyFormat] = useState<'xlsx' | 'pdf' | null>(null);
  const [portalNode, setPortalNode] = useState<HTMLElement | null>(null);

  const exportPermission: PermissionKey | undefined = ({ 'produccion-area': 'produccion_area.export', inyeccion: 'inyeccion.export', banda: 'banda.export' } as Record<string, PermissionKey>)[moduleId];
  const exportAllowed = !exportPermission || can(exportPermission);

  const fileBaseName = `${moduleName}_${currentTenant.id}_${new Date().toISOString().slice(0, 10)}`;

  const runExport = (format: 'xlsx' | 'pdf') => {
    if (!exportAllowed) return;
    try {
      setBusyFormat(format);
      const options = {
        rootId,
        moduleName,
        tenantName: currentTenant.name,
        fileBaseName
      };

      if (format === 'xlsx') {
        exportModuleAsXlsx(options);
      } else {
        exportModuleAsPdf(options);
      }

      addAuditLog(
        'EXPORT',
        `EXPORT_${format.toUpperCase()}`,
        `Modulo ${moduleId} exportado a ${format.toUpperCase()} para tenant ${currentTenant.id}`
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Exportacion fallida';
      alert(message);
    } finally {
      window.setTimeout(() => setBusyFormat(null), 250);
    }
  };

  useLayoutEffect(() => {
    const root = document.getElementById(rootId);
    if (!root) return;

    // Some modules mount filters after their data has loaded.
    const updateTarget = () => {
      const target = root.querySelector<HTMLElement>('[data-module-export-actions]');
      setPortalNode(previous => previous === target ? previous : target);
    };
    updateTarget();
    const observer = new MutationObserver(updateTarget);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [rootId, moduleId]);

  const actions = (
    <>
      <button
        type="button"
        onClick={() => runExport('xlsx')}
        disabled={busyFormat !== null}
        className="flex h-7 items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 text-[10px] font-mono font-medium text-emerald-700 transition hover:bg-emerald-100 disabled:cursor-wait disabled:opacity-60"
        title="Exportar modulo a XLSX"
      >
        <FileSpreadsheet className="h-3.5 w-3.5" />
        XLSX
      </button>
      <button
        type="button"
        onClick={() => runExport('pdf')}
        disabled={busyFormat !== null}
        className="flex h-7 items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 text-[10px] font-mono font-medium text-rose-700 transition hover:bg-rose-100 disabled:cursor-wait disabled:opacity-60"
        title="Exportar modulo a PDF"
      >
        <FileDown className="h-3.5 w-3.5" />
        PDF
      </button>
    </>
  );

  if (!exportAllowed) return null;

  if (portalNode) {
    return createPortal(actions, portalNode);
  }

  return <div className="mb-4 flex justify-end gap-2 print:hidden">{actions}</div>;
};
