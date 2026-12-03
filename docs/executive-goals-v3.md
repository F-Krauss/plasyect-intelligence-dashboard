# Metas diarias del ejecutivo V3

Disponible en https://t-efficiency.com/dashboards-plasyect-v3/?revision=executive-goals-20261105.

## Uso y cálculo

- **Acumulado Inyección / Banda**: suma independiente de las salidas registradas de cada área, a partir de `productionHourly`. No suma Embarque, Calidad ni otros departamentos.
- **Avance acumulado**: acumulado del área / meta esperada a la hora de consulta. Se mantiene la jornada ejecutiva existente de 09:00–20:00, en `America/Mexico_City`. Los días anteriores aportan su meta completa; hoy aporta la fracción transcurrida; las fechas futuras no aportan meta esperada.
- **Cumplimiento**: acumulado / meta completa de la fecha o suma de las metas del rango. El porcentaje total es ponderado por las metas, no un promedio de porcentajes diarios. Se permite superar 100%.
- **Editar metas diarias**: Dirección y Administración pueden guardar ambas metas para una fecha. Las fechas conservan sus propios valores; el guardado es compartido por el servidor. El botón Editar de cada fila abre esa fecha.
- Mientras una fecha no tenga metas guardadas se identifica como **Base**, con 3,300 pares por área (referencia inicial heredada del ejecutivo, no una meta histórica confirmada). Una meta de 0 indica día sin meta; su porcentaje se muestra como —. La tabla conserva días sin escaneos.
- Los filtros de modelo y turno reducen la producción; las metas siguen siendo diarias de planta. Los filtros de cliente, etapa y estado mantienen el alcance previo del ejecutivo para los pedidos y WIP.
- **Actualizar** recarga las metas del servidor. El avance esperado se actualiza cada minuto mientras la pantalla permanece abierta.

## Persistencia

`GET /api/executive/goals?fechaInicio=YYYY-MM-DD&fechaFin=YYYY-MM-DD` devuelve las metas guardadas y los valores base. `PUT /api/executive/goals/:fecha` valida metas enteras no negativas y exige la versión leída para impedir sobreescrituras entre sesiones. Las escrituras autorizadas actualizan la meta y su historial en una misma transacción.

Migración aditiva: `backend/migrations/011_executive_daily_goals_v3.sql`. Tablas `executive_daily_goals_v3` y `executive_daily_goal_history_v3`, por planta y fecha, con RLS y sin acceso de los roles públicos de Supabase. No modifica tablas BigZap, metas de los módulos de área ni V2.

## Entrega verificada — 5 de noviembre de 2026

- API: proyecto `dashboard-plasyect`, región `us-central1`, servicio `plasyect-api-v3`, revisión `plasyect-api-v3-00002-sfq`, 100% de tráfico.
- Frontend: Hostinger, sitio `plasyect-v3.t-efficiency.com`, raíz existente `public_html/dashboards-plasyect-v3`. Conserva el redirect al portal y los assets anteriores para sesiones abiertas.
- Pruebas: `npm test` (14 aprobadas), `npm run backend:test` (40 aprobadas), `npm run backend:build` y build frontend V3 aprobados. TypeScript de los archivos nuevos aprobado. La revisión general `npm run lint` conserva errores de tipos previos en otras vistas y herramientas; consultar el log de evidencia.
- PostgreSQL: simulación de migración revertida antes de aplicar; nuevas tablas ausentes antes de la migración, RLS y privilegios verificados después. Guardado, historial y conflicto de versiones probados en una transacción revertida.
- API publicada: autenticación, guardado/lectura, actualización, historial y respuestas 400/401/409 verificados con una fecha futura reservada; registros de prueba retirados.
- UI publicada: pares y porcentajes del 3–5 de noviembre conciliados con la API; editor por fecha, escritorio 1440×1050, móvil 390×844 y desplazamiento horizontal de tabla verificados. Sin errores de aplicación, advertencias de consola ni fallos de red relevantes. El favicon 404 preexistente se excluye de esa comprobación.
- HTML de página principal y V2, y tráfico/revisión de `plasyect-api`, comparados antes y después sin cambios.

Evidencia y paquetes: `output/releases/executive-goals-20261105/` (no se incluyen credenciales).

## Reversión

Restaurar `previous-v3-rollback.zip` exclusivamente en la raíz V3 de Hostinger. Reasignar el tráfico de `plasyect-api-v3` a `plasyect-api-v3-00001-299` si es necesario. Conservar las nuevas tablas para no perder metas introducidas por operadores; revertir la aplicación no requiere borrar datos.
