-- Seed projection access once from existing read access; future edits use the permission editor.
with area_permissions(area, source_permission) as (values
  ('almacen','pipeline_lote.view'), ('inyeccion','inyeccion.view'), ('calidad','calidad.view'),
  ('aduana','aduana_liberacion.view'), ('banda','banda.view'), ('embarque','embarque.view'),
  ('entregas','embarque.view'), ('salidas_tercera','banda.view')
), additions as (
  select r.role, jsonb_agg('produccion_area.project_' || a.area) as permissions
  from public.access_roles r cross join area_permissions a
  where r.permissions ? a.source_permission or r.permissions ? 'configuracion.manage_permissions'
  group by r.role
)
update public.access_roles r set permissions = (
  select jsonb_agg(distinct permission) from jsonb_array_elements(r.permissions || a.permissions) as p(permission)
), updated_at = now() from additions a where a.role = r.role;
