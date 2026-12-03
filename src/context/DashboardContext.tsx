import { computeWorkingHours } from '../utils/schedule';
import React, { createContext, useContext, useState, useEffect } from 'react';
import {
  Order,
  Batch,
  Machine,
  Band,
  QualityDefect,
  AuditLog,
  Tenant,
  Role,
  UserSession,
  TenantId,
  StageId,
  AppUser,
  PermissionKey,
  ProductionTurn,
  ProductionGoal,
  ProductionAreaId,
  SemaphoreConfig
} from '../types';
import { TENANTS } from '../data/appConfig';
import { backendEnabled, dashboardApi, sendApiMutation } from '../api/dashboardApi';
import { clearHeavyLocalCaches, getStoredJson, getStoredString, setStoredJson, setStoredString } from '../utils/storage';

import { useAuth } from '../auth/AuthContext';

const DEFAULT_TURNS: Omit<ProductionTurn, 'tenantId'>[] = [
  { id: 'turno_manana', code: 'MAÑANA', name: 'Turno Mañana', startTime: '07:00', endTime: '14:59', active: true },
  { id: 'turno_tarde', code: 'TARDE', name: 'Turno Tarde', startTime: '15:00', endTime: '22:59', active: true },
  { id: 'turno_noche', code: 'NOCHE', name: 'Turno Noche', startTime: '23:00', endTime: '06:59', active: true }
];

const createDefaultTurns = (tenantId: TenantId): ProductionTurn[] =>
  DEFAULT_TURNS.map(turn => ({ ...turn, tenantId }));

interface DashboardContextType {
  tenants: Tenant[];
  currentTenant: Tenant;
  setCurrentTenant: (tenantId: TenantId) => void;
  currentUser: UserSession;
  users: AppUser[];
  turns: ProductionTurn[];
  productionGoals: ProductionGoal[];
  addTurn: (turn: Omit<ProductionTurn, 'id' | 'tenantId'>) => void;
  updateTurn: (turnId: string, updates: Partial<Omit<ProductionTurn, 'id' | 'tenantId'>>) => void;
  addProductionGoal: (goal: Omit<ProductionGoal, 'id' | 'tenantId'>) => void;
  updateProductionGoal: (goalId: string, updates: Partial<Omit<ProductionGoal, 'id' | 'tenantId'>>) => void;
  getEffectivePermissions: (user?: AppUser) => Set<PermissionKey>;
  can: (permission: PermissionKey) => boolean;
  getGoalForAreaTurn: (area: ProductionAreaId, turnCode?: string) => ProductionGoal | undefined;
  dailyProdTarget: number;
  setDailyProdTarget: (v: number) => void;
  semaphoreConfig: SemaphoreConfig;
  setSemaphoreConfig: (v: SemaphoreConfig) => void;
  workingHours: number;
  orders: Order[];
  batches: Batch[];
  machines: Machine[];
  bands: Band[];
  defects: QualityDefect[];
  audits: AuditLog[];
  isDataLoading: boolean;
  dataLoadError: string | null;
  exchangeRate: number;
  setExchangeRate: (rate: number) => void;
  isOffline: boolean;
  toggleOffline: () => void;
  offlineQueue: any[];
  addAuditLog: (module: string, event: string, details: string) => void;
  addOrder: (order: Partial<Order>) => void;
  updateOrderDiscount: (orderId: string, discount: number, authorized: boolean) => void;
  moveBatchStage: (batchId: string, nextStage: StageId) => void;
  updateBatchStatus: (batchId: string, status: Batch['status']) => void;
  addBatch: (batch: Partial<Batch>) => void;
  softDeleteBatch: (batchId: string) => void;
  restoreBatch: (batchId: string) => void;
  addDefect: (defect: Partial<QualityDefect>) => void;
  resolveDefect: (defectId: string) => void;
  syncOfflineQueue: () => void;
}

const DashboardContext = createContext<DashboardContextType | undefined>(undefined);

export const DashboardProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Config state
  const [currentTenantId, setCurrentTenantId] = useState<TenantId>(() => {
    return (getStoredString('plasyect_tenant_id') as TenantId) || 'plasyect_matriz';
  });
  
  const auth = useAuth();
  const users = auth.users;
  const account = auth.session!.user;
  const currentUser: UserSession = { id: account.id, username: account.username, email: account.username, role: account.roles[0], roles: account.roles, require2FA: false, has2FAVerified: true };

  const [turns, setTurns] = useState<ProductionTurn[]>(() => {
    return getStoredJson<ProductionTurn[]>('plasyect_config_turns', createDefaultTurns('plasyect_matriz'));
  });

  const [productionGoals, setProductionGoals] = useState<ProductionGoal[]>(() => {
    return getStoredJson<ProductionGoal[]>('plasyect_config_goals', []);
  });

  const [exchangeRate, setExchangeRateState] = useState<number>(() => {
    return parseFloat(getStoredString('plasyect_exchange_rate') || '18.45');
  });

  const [dailyProdTarget, setDailyProdTargetState] = useState<number>(() => {
    return parseInt(getStoredString('plasyect_daily_prod_target') || '3300', 10);
  });

  const [semaphoreConfig, setSemaphoreConfigState] = useState<SemaphoreConfig>(() => {
    return getStoredJson<SemaphoreConfig>('plasyect_semaphore_config', { greenDays: 7, yellowDays: 4, redDays: 2 });
  });

  const [isOffline, setIsOffline] = useState(false);
  const [offlineQueue, setOfflineQueue] = useState<any[]>(() => {
    return getStoredJson<any[]>('plasyect_offline_queue', []);
  });

  // Business entities state
  const [orders, setOrders] = useState<Order[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [machines, setMachines] = useState<Machine[]>([]);
  const [bands, setBands] = useState<Band[]>([]);
  const [defects, setDefects] = useState<QualityDefect[]>([]);
  const [audits, setAudits] = useState<AuditLog[]>([]);
  const [isDataLoading, setIsDataLoading] = useState(backendEnabled);
  const [dataLoadError, setDataLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!backendEnabled) {
      setIsDataLoading(false);
      return;
    }
    clearHeavyLocalCaches();
    let active = true;
    setIsDataLoading(true);
    setDataLoadError(null);
    dashboardApi.bootstrap()
      .then(data => {
        if (!active) return;
        setOrders(data.orders);
        setBatches(data.batches);
        setMachines(data.machines);
        setBands(data.bands);
        setDefects(data.defects);
        setAudits(data.audits);
      })
      .catch(error => {
        console.warn('Backend bootstrap failed. No local mock data will be used.', error);
        if (!active) return;
        setDataLoadError('No se pudo cargar informacion base.');
        setOrders([]);
        setBatches([]);
        setMachines([]);
        setBands([]);
        setDefects([]);
        setAudits([]);
      })
      .finally(() => {
        if (active) setIsDataLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Save to Web LocalStorage on change
  useEffect(() => {
    setStoredString('plasyect_tenant_id', currentTenantId);
  }, [currentTenantId]);

  useEffect(() => {
    setStoredJson('plasyect_config_turns', turns);
  }, [turns]);

  useEffect(() => {
    setStoredJson('plasyect_config_goals', productionGoals);
  }, [productionGoals]);

  useEffect(() => {
    setStoredJson('plasyect_offline_queue', offlineQueue);
  }, [offlineQueue]);

  const currentTenant = TENANTS.find(t => t.id === currentTenantId) || TENANTS[0];
  const tenantUsers = users.filter(user => user.tenantId === currentTenantId);
  const tenantTurns = turns.filter(turn => turn.tenantId === currentTenantId);
  const tenantGoals = productionGoals.filter(goal => goal.tenantId === currentTenantId);

  const getEffectivePermissions = (user?: AppUser): Set<PermissionKey> => {
    if (!user) return new Set(auth.session?.permissions ?? []);
    if (!user.active) return new Set();
    const permissions = new Set(user.roles.flatMap(role => auth.session!.rolePermissions[role] ?? []));
    for (const [key, allowed] of Object.entries(user.permissionOverrides)) {
      if (allowed) permissions.add(key as PermissionKey); else permissions.delete(key as PermissionKey);
    }
    return permissions;
  };
  const can = (permission: PermissionKey) => auth.session!.permissions.includes(permission);

  const getGoalForAreaTurn = (area: ProductionAreaId, turnCode?: string) => {
    const activeTurns = tenantTurns.filter(turn => turn.active);
    const matchingTurn = turnCode
      ? activeTurns.find(turn => turn.code === turnCode || turn.name === turnCode || turn.id === turnCode)
      : activeTurns[0];
    return tenantGoals.find(goal => goal.active && goal.area === area && (!matchingTurn || goal.turnId === matchingTurn.id));
  };

  const addTurn = (turn: Omit<ProductionTurn, 'id' | 'tenantId'>) => {
    const newTurn: ProductionTurn = {
      ...turn,
      id: `turn_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      tenantId: currentTenantId
    };
    setTurns(prev => [newTurn, ...prev]);
    addAuditLog('CONFIG', 'TURN_CREATED', `Turno ${newTurn.name} creado (${newTurn.startTime}-${newTurn.endTime})`);
  };

  const updateTurn = (turnId: string, updates: Partial<Omit<ProductionTurn, 'id' | 'tenantId'>>) => {
    setTurns(prev => prev.map(turn => {
      if (turn.id !== turnId) return turn;
      const updated = { ...turn, ...updates };
      addAuditLog('CONFIG', 'TURN_UPDATED', `Turno ${updated.name} actualizado`);
      return updated;
    }));
  };

  const addProductionGoal = (goal: Omit<ProductionGoal, 'id' | 'tenantId'>) => {
    const newGoal: ProductionGoal = {
      ...goal,
      id: `goal_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      tenantId: currentTenantId
    };
    setProductionGoals(prev => [newGoal, ...prev]);
    addAuditLog('CONFIG', 'PRODUCTION_GOAL_CREATED', `Meta creada para ${newGoal.area}: ${newGoal.metaTurno} pares por turno`);
  };

  const updateProductionGoal = (goalId: string, updates: Partial<Omit<ProductionGoal, 'id' | 'tenantId'>>) => {
    setProductionGoals(prev => prev.map(goal => {
      if (goal.id !== goalId) return goal;
      const updated = { ...goal, ...updates };
      addAuditLog('CONFIG', 'PRODUCTION_GOAL_UPDATED', `Meta actualizada para ${updated.area}: ${updated.metaTurno} pares por turno`);
      return updated;
    }));
  };

  const setExchangeRate = (rate: number) => {
    setExchangeRateState(rate);
    setStoredString('plasyect_exchange_rate', rate.toString());
    addAuditLog('CONFIG', 'EXCHANGE_RATE_CHANGED', `Tasa de cambio manual establecida en $${rate} MXN/USD`);
  };

  const setDailyProdTarget = (v: number) => {
    setDailyProdTargetState(v);
    setStoredString('plasyect_daily_prod_target', v.toString());
  };

  const setSemaphoreConfig = (v: SemaphoreConfig) => {
    setSemaphoreConfigState(v);
    setStoredJson('plasyect_semaphore_config', v);
  };


  const workingHours = computeWorkingHours(tenantTurns.filter(t => t.active));

  const addAuditLog = (module: string, event: string, details: string) => {
    const newLog: AuditLog = {
      id: `aud_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      tenantId: currentTenantId,
      timestamp: new Date().toISOString(),
      userId: currentUser.email,
      userRole: currentUser.role,
      event,
      module,
      details
    };
    setAudits(prev => [newLog, ...prev]);
    sendApiMutation(dashboardApi.createAudit(newLog));
  };

  const setTenantIdAndLog = (id: TenantId) => {
    setCurrentTenantId(id);
    const targetName = TENANTS.find(t => t.id === id)?.name || id;
    const newLog: AuditLog = {
      id: `aud_${Date.now()}`,
      tenantId: id,
      timestamp: new Date().toISOString(),
      userId: currentUser.email,
      userRole: currentUser.role,
      event: 'TENANT_SWITCH',
      module: 'SYSTEM',
      details: `Cambiado a sucursal/tenant: ${targetName}`
    };
    setAudits(prev => [newLog, ...prev]);
  };

  const toggleOffline = () => {
    setIsOffline(prev => {
      const next = !prev;
      addAuditLog('SYSTEM', next ? 'OFFLINE_ENTERED' : 'ONLINE_ENTERED', `Modo sin conexión ${next ? 'ACTIVADO' : 'DESACTIVADO'}`);
      if (!next && offlineQueue.length > 0) {
        // Just returned online
        syncOfflineQueue();
      }
      return next;
    });
  };

  const syncOfflineQueue = () => {
    offlineQueue.forEach(item => {
      addAuditLog('OFFLINE_SYNC', 'SYNC_ITEM', `Sincronizada acción local: ${item.action} - Detalles: ${JSON.stringify(item.payload)}`);
    });
    setOfflineQueue([]);
    addAuditLog('OFFLINE_SYNC', 'SYNC_COMPLETED', `Sincronización de cola completada con éxito. Multi-inquilino aislado.`);
  };

  // Business Actions
  const addOrder = (order: Partial<Order>) => {
    if (!can('orders.manage')) return;
    const ocrOrder = order as Partial<Order> & { modelo?: string };
    const newOrder: Order = {
      id: order.id || `PED-ERP-${Date.now()}`,
      tenantId: currentTenantId,
      clientId: order.clientId || order.cliente || 'pendiente_ocr',
      clientName: order.clientName || order.cliente || 'Pendiente OCR',
      modelId: order.modelId || ocrOrder.modelo || 'pendiente_ocr',
      modelName: order.modelName || ocrOrder.modelo || 'Pendiente OCR',
      color: order.color || 'Pendiente OCR',
      quantity: order.quantity || order.totalPares || 0,
      exchangeRate: exchangeRate,
      totalUSD: order.totalUSD || 0,
      totalMXN: (order.totalUSD || 0) * exchangeRate,
      createdAt: order.createdAt || order.fechaAlta || new Date().toISOString(),
      // Sin fecha de entrega fabricada: si no viene, queda vacia (N/D). La fecha
      // real de compromiso proviene del FDB (pedido_fecha_salida).
      deliveryDate: order.deliveryDate || '',
      status: order.status || 'PENDIENTE',
      discountAuthorized: order.discountAuthorized || false,
      discountPercentage: order.discountPercentage || 0
    };

    if (isOffline) {
      setOfflineQueue(prev => [...prev, { id: `off_${Date.now()}`, action: 'ADD_ORDER', payload: newOrder, timestamp: new Date().toISOString() }]);
    } else {
      setOrders(prev => [newOrder, ...prev]);
      addAuditLog('COMERCIAL', 'ORDER_CREATED', `Nuevo pedido ${newOrder.id} creado para ${newOrder.clientName}. Folio: ${newOrder.id}`);
      sendApiMutation(dashboardApi.createOrder(newOrder));
    }
  };

  const updateOrderDiscount = (orderId: string, discount: number, authorized: boolean) => {
    if (!can('orders.authorize_discount')) return;
    setOrders(prev => prev.map(o => {
      if (o.id === orderId) {
        const updated = {
          ...o,
          discountPercentage: discount,
          discountAuthorized: authorized,
          totalUSD: o.totalUSD * (1 - discount / 100),
          totalMXN: (o.totalUSD * (1 - discount / 100)) * o.exchangeRate
        };
        addAuditLog('COMERCIAL', 'DISCOUNT_AUTHORIZED_CHECK', 
          `Descuento de ${discount}% para ${orderId} ${authorized ? 'APROBADO por rol superior' : 'SOLICITADO / PENDIENTE'}`
        );
        sendApiMutation(dashboardApi.updateOrderDiscount(orderId, discount, authorized));
        return updated;
      }
      return o;
    }));
  };

  const moveBatchStage = (batchId: string, nextStage: StageId) => {
    if (!can('batches.manage')) return;
    setBatches(prev => prev.map(b => {
      if (b.id === batchId) {
        const prevStage = b.stage;
        const isDelivered = nextStage === 'facturacion';
        const updated = {
          ...b,
          stage: nextStage,
          etapaActual: nextStage,
          status: isDelivered ? 'ENTREGADO' as Batch['status'] : b.status,
          estatus: isDelivered ? 'ENTREGADO' as Batch['estatus'] : b.estatus,
          ultimoEscaneo: new Date().toISOString(),
          lastUpdate: new Date().toISOString()
        };
        
        if (isOffline) {
          setOfflineQueue(prevQueue => [...prevQueue, { id: `off_${Date.now()}`, action: 'MOVE_BATCH', payload: { batchId, nextStage }, timestamp: new Date().toISOString() }]);
        } else {
          addAuditLog('PRODUCCION', 'BATCH_STAGE_CHANGED', 
            `Lote ${batchId} movido de [${prevStage}] a [${nextStage}]`
          );
          sendApiMutation(dashboardApi.moveBatchStage(batchId, nextStage));
        }
        return updated;
      }
      return b;
    }));
  };

  const updateBatchStatus = (batchId: string, status: Batch['status']) => {
    if (!can('batches.manage')) return;
    setBatches(prev => prev.map(b => {
      if (b.id === batchId) {
        const prevStatus = b.status;
        const updated = { ...b, status, lastUpdate: new Date().toISOString() };
        addAuditLog('PRODUCCION', 'BATCH_STATUS_CHANGED', 
          `Estatus de lote ${batchId} cambiado de [${prevStatus}] a [${status}]`
        );
        sendApiMutation(dashboardApi.updateBatchStatus(batchId, status));
        return updated;
      }
      return b;
    }));
  };

  const addBatch = (batch: Partial<Batch>) => {
    if (!can('batches.manage')) return;
    const newBatch: Batch = {
      id: batch.id || `LOTE-ERP-${Date.now()}`,
      tenantId: currentTenantId,
      orderId: batch.orderId || '',
      modelId: batch.modelId || batch.modelo || 'pendiente_ocr',
      modelName: batch.modelName || batch.modelo || 'Pendiente OCR',
      color: batch.color || 'Pendiente OCR',
      size: batch.size || 0,
      quantityShoes: batch.quantityShoes || batch.totalPares || 0,
      stage: batch.stage || 'alta_pedido',
      machineId: batch.machineId,
      operatorId: batch.operatorId || 'Pendiente OCR',
      densityMeasured: batch.densityMeasured || 0,
      shrinkageRatio: batch.shrinkageRatio || 0,
      temperatureTarget: batch.temperatureTarget || 0,
      cycleTimeSeconds: batch.cycleTimeSeconds || 0,
      status: batch.status || 'OPTIMO',
      defectRate: batch.defectRate || 0.0,
      lastUpdate: new Date().toISOString()
    };

    if (isOffline) {
      setOfflineQueue(prev => [...prev, { id: `off_${Date.now()}`, action: 'ADD_BATCH', payload: newBatch, timestamp: new Date().toISOString() }]);
    } else {
      setBatches(prev => [newBatch, ...prev]);
      addAuditLog('PRODUCCION', 'BATCH_CREATED', `Nuevo Lote ${newBatch.id} asignado para modelo ${newBatch.modelName}`);
      sendApiMutation(dashboardApi.createBatch(newBatch));
    }
  };

  const softDeleteBatch = (batchId: string) => {
    if (!can('batches.manage')) return;
    setBatches(prev => prev.map(b => {
      if (b.id === batchId) {
        addAuditLog('PRODUCCION', 'BATCH_ARCHIVED', `Lote ${batchId} ARCHIVADO. Purga automática programada en 30 días.`);
        sendApiMutation(dashboardApi.archiveBatch(batchId));
        return { ...b, status: 'ARCHIVED' as any, archivedAt: new Date().toISOString() };
      }
      return b;
    }));
  };

  const restoreBatch = (batchId: string) => {
    if (!can('batches.manage')) return;
    setBatches(prev => prev.map(b => {
      if (b.id === batchId) {
        addAuditLog('PRODUCCION', 'BATCH_RESTORED', `Lote ${batchId} RESTAURADO desde el archivo.`);
        const { archivedAt, ...rest } = b;
        sendApiMutation(dashboardApi.restoreBatch(batchId));
        return { ...rest, status: 'OPTIMO', lastUpdate: new Date().toISOString() } as Batch;
      }
      return b;
    }));
  };

  const addDefect = (defect: Partial<QualityDefect>) => {
    if (!can('quality.manage')) return;
    const newDefect: QualityDefect = {
      id: `def_${Date.now()}`,
      batchId: defect.batchId || '',
      defectType: defect.defectType || 'BURBUJA',
      severity: defect.severity || 'LEVE',
      detectedAt: new Date().toISOString(),
      inspectorName: defect.inspectorName || 'Inspector Turno',
      notes: defect.notes || '',
      resolved: false
    };

    setDefects(prev => [newDefect, ...prev]);
    sendApiMutation(dashboardApi.createDefect(newDefect));

    // Automatically update related batch status triggers when severe defects appear
    if (newDefect.severity === 'GRAVE') {
      updateBatchStatus(newDefect.batchId, 'CRITICO');
    } else if (newDefect.severity === 'MODERADO') {
      updateBatchStatus(newDefect.batchId, 'ALERTA');
    }

    addAuditLog('CALIDAD', 'DEFECT_REPORTED', 
      `Defecto [${newDefect.defectType}] (${newDefect.severity}) reportado en Lote ${newDefect.batchId}`
    );
  };

  const resolveDefect = (defectId: string) => {
    if (!can('quality.manage')) return;
    setDefects(prev => prev.map(d => {
      if (d.id === defectId) {
        addAuditLog('CALIDAD', 'DEFECT_RESOLVED', `Defecto ${d.defectType} resuelto por inspector en Lote ${d.batchId}`);
        sendApiMutation(dashboardApi.resolveDefect(defectId));
        return { ...d, resolved: true };
      }
      return d;
    }));
  };

  return (
    <DashboardContext.Provider value={{
      tenants: TENANTS,
      currentTenant,
      setCurrentTenant: setTenantIdAndLog,
      currentUser,
      users: tenantUsers,
      turns: tenantTurns,
      productionGoals: tenantGoals,
      addTurn,
      updateTurn,
      addProductionGoal,
      updateProductionGoal,
      getEffectivePermissions,
      can,
      getGoalForAreaTurn,
      dailyProdTarget,
      setDailyProdTarget,
      semaphoreConfig,
      setSemaphoreConfig,
      workingHours,
      orders,
      batches,
      machines,
      bands,
      defects,
      audits,
      isDataLoading,
      dataLoadError,
      exchangeRate,
      setExchangeRate,
      isOffline,
      toggleOffline,
      offlineQueue,
      addAuditLog,
      addOrder,
      updateOrderDiscount,
      moveBatchStage,
      updateBatchStatus,
      addBatch,
      softDeleteBatch,
      restoreBatch,
      addDefect,
      resolveDefect,
      syncOfflineQueue
    }}>
      {children}
    </DashboardContext.Provider>
  );
};

export const useDashboard = () => {
  const context = useContext(DashboardContext);
  if (context === undefined) {
    throw new Error('useDashboard must be used within a DashboardProvider');
  }
  return context;
};
