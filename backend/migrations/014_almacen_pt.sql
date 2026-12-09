-- Map department 35 in the ERP catalog and its tarjetas_viajeras view.
-- BigZap sync owns the displayed department name.
insert into public.bigzap_departamentos (codigo, nombre, stage_id, orden)
values ('35', 'ALMACEN PT', 'almacen_pt', 7)
on conflict (codigo) do update set stage_id = excluded.stage_id;

-- Grant projection to administrators; other roles can be assigned it independently.
update public.access_roles
set permissions = permissions || '["produccion_area.project_almacen_pt"]'::jsonb,
    updated_at = now()
where permissions ? 'configuracion.manage_permissions'
  and not (permissions ? 'produccion_area.project_almacen_pt');
