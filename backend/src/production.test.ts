import { summarizeOrderRisk, type OrderPipelineRow } from './erp.js';
import { describe, expect, it } from 'vitest';
import { productionOrderBreakdown, productionExits, type ScanEvent } from './production.js';
const scan=(lote:number,gen_por:string|null,depto:string,day='02'):ScanEvent=>({programa:1,lote,gen_por,depto,escaneado_at:`2026-11-${day}T16:00:00Z`});
describe('BigZap scan exits',()=>{
  it('credits the origin, even if the lot traverses several areas between synchronizations',()=>{
    const events=productionExits([scan(1,'10','15'),scan(1,'15','20'),scan(1,'20','25'),scan(1,'25','30'),scan(1,'30','40')]);
    expect(events.map(x=>x.area)).toEqual(['ALMACEN','INYECCION','CALIDAD','ADUANA','BANDA']);
  });
  it('keeps stock/new lots out of production and excludes internal Banda hops',()=>{
    expect(productionExits([scan(1,null,'01'),scan(2,'30','35'),scan(3,'15','15')])).toEqual([]);
  });
  it('deduplicates rereads and preserves the first production date through rework',()=>{
    const events=productionExits([scan(1,'15','20','04'),scan(1,'15','40','02'),scan(1,'15','40','02')]);
    expect(events).toHaveLength(1);expect(events[0].escaneado_at).toContain('11-02');
  });
  it('keeps third-party exits separate and records shipping only after exit',()=>{
    expect(productionExits([scan(1,'39','40'),scan(2,'40','50')]).map(x=>x.area)).toEqual(['SALIDAS_TERCERA','EMBARQUE']);
  });
  it('preserves historical Banda output across the plant-day cutoff without double credit', () => {
    const historical = { ...scan(1, '35', '39'), escaneado_at: '2026-11-26T05:59:59Z' };
    const lateShipping = { ...scan(1, '35', '40'), escaneado_at: '2026-11-26T06:00:00Z' };
    expect(productionExits([historical, lateShipping])).toEqual([
      { ...historical, area: 'BANDA' }, { ...lateShipping, area: 'ALMACEN_PT' }
    ]);
  });
  it('includes historical 35→40 exits in Almacén PT and keeps the legacy Banda attribution', () => {
    const first = scan(1, '35', '40', '02');
    const reread = scan(1, '35', '40', '29');
    expect(productionExits([first, reread])).toEqual([
      { ...first, area: 'BANDA' }, { ...first, area: 'ALMACEN_PT' }
    ]);
  });
  it('credits each allowed route to its origin once per card and preserves Terceras and shipping', () => {
    const events = productionExits([
      scan(1, '30', '35', '26'), scan(1, '35', '40', '27'), scan(1, '35', '40', '28'), scan(1, '30', '40', '29'),
      scan(2, '30', '40', '26'), scan(3, '30', '35', '26'),
      scan(4, '35', '39', '26'), scan(4, '39', '40', '27'), scan(4, '40', '50', '28'),
      scan(5, '30', '25', '26')
    ]);
    expect(events.map(({ lote, area, depto }) => [lote, area, depto])).toEqual([
      [1, 'BANDA', '35'], [1, 'ALMACEN_PT', '40'], [2, 'BANDA', '40'], [3, 'BANDA', '35'],
      [4, 'SALIDAS_TERCERA', '40'], [4, 'EMBARQUE', '50']
    ]);
  });
});

it('a fully produced order remains open until its pairs have an exit scan', () => {
  const ready = { totalPares: 100, producedPairs: 100, shippedPairs: 0, progress: 100, risk: 'VENCIDO' } as OrderPipelineRow;
  const shipped = { ...ready, shippedPairs: 100 };
  expect(summarizeOrderRisk([ready, shipped])).toMatchObject({ totalOpen: 1, vencido: 1 });
});

describe('production by order for a shared traveler card', () => {
  const orders = [
    { folio: 100, pedido: 'OC-A', pares: 40 },
    { folio: 200, pedido: 'OC-B', pares: 60 }
  ];

  it('reports the two order shares without adding any production to the scan', () => {
    expect(productionOrderBreakdown(100, orders)).toEqual({ pedido: 'OC-A / OC-B', pedidos: orders });
  });

  it('keeps unmatched pairs visible and does not credit inconsistent detail', () => {
    const unassigned = { folio: null, pedido: 'S/Pedido' };
    expect(productionOrderBreakdown(110, orders).pedidos).toEqual([...orders, { ...unassigned, pares: 10 }]);
    expect(productionOrderBreakdown(90, orders).pedidos).toEqual([{ ...unassigned, pares: 90 }]);
  });
});
