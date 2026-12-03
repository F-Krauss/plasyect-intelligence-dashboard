import { summarizeOrderRisk, type OrderPipelineRow } from './erp.js';
import { describe, expect, it } from 'vitest';
import { productionExits, type ScanEvent } from './production.js';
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
});

it('a fully produced order remains open until its pairs have an exit scan', () => {
  const ready = { totalPares: 100, producedPairs: 100, shippedPairs: 0, progress: 100, risk: 'VENCIDO' } as OrderPipelineRow;
  const shipped = { ...ready, shippedPairs: 100 };
  expect(summarizeOrderRisk([ready, shipped])).toMatchObject({ totalOpen: 1, vencido: 1 });
});
