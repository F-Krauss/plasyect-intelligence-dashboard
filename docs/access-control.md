# Acceso y administración de usuarios

La aplicación exige usuario y contraseña antes de cargar datos. En Configuración, Usuarios permite crear cuentas, editar su nombre, restablecer contraseñas, asignar varios roles y activar o desactivar cuentas. Permisos configura los permisos de cada uno de los cuatro roles existentes. Una cuenta recibe la unión de sus roles; las excepciones individuales existentes en el contrato de la API se aplican después.

El backend consulta la cuenta y la política vigente en cada solicitud. No confía en roles enviados por el navegador ni en el contenido anterior de `localStorage`. Las contraseñas se guardan con scrypt y sal aleatoria; nunca se devuelven por la API. Los tokens duran 12 horas, se guardan en `sessionStorage` y se revocan al desactivar una cuenta, restablecer su contraseña o cerrar sesión. Cerrar sesión revoca todas las sesiones de esa cuenta. Diez fallos de contraseña bloquean la cuenta durante 15 minutos; un administrador puede desbloquearla al restablecer su contraseña. El login tiene además un límite por IP y proceso de 30 solicitudes por minuto.

Los cambios administrativos se serializan mediante una transacción y un advisory lock de Postgres. Se impide eliminar el último administrador activo que conserve `configuracion.view`, `configuracion.manage_users` y `configuracion.manage_permissions`. Crear cuentas con roles requiere administrar usuarios y permisos; modificar roles requiere administrar permisos. Un administrador de usuarios sin administración de permisos no puede modificar cuentas administrativas. Los eventos de acceso se guardan en `access_events` dentro de la misma transacción.

## Preparación de una publicación

Este cambio de código no aplica migraciones, crea cuentas reales ni despliega servicios. Antes de publicarlo:

1. Confirmar proyecto, base de datos, servicio, secreto JWT (al menos 32 caracteres), cuenta de servicio, orígenes CORS y revisión de rollback. La API de acceso requiere `DATABASE_URL`; no utiliza la alternativa REST ni memoria como respaldo.
2. Respaldar el esquema y sus datos mediante el procedimiento habitual de la base. Probar `backend/migrations/010_access_control.sql` en una copia aislada. Es aditiva e idempotente: agrega `access_users`, `access_roles` y `access_events`; no modifica BigZap ni las cuentas de presentación de `app_users`.
3. Con autorización sobre el destino, aplicar la migración y compilar el backend con `npm --prefix backend run build`. Proporcionar `AUTH_ADMIN_USERNAME` y `AUTH_ADMIN_PASSWORD` mediante un entorno seguro y ejecutar `node backend/scripts/init-access-admin.mjs`. El script solo inicializa una base sin cuentas de acceso. No imprimir ni pasar contraseñas en argumentos. Borrar esas variables al terminar.
4. Recrear las cuentas reales desde Usuarios. Las identidades y contraseñas de demostración almacenadas en navegadores no se importan; sus claves antiguas se eliminan al abrir el frontend nuevo.
5. Publicar frontend y API de forma coordinada. El endpoint `/api/auth/auto` deja de emitir tokens y los tokens antiguos no son válidos. Verificar con un administrador y un operador reales: login, alta, edición de roles sin cambiar contraseña, rechazo 403 en administración, desactivación, cierre de sesión y acceso móvil.
6. Configurar los consumidores internos antes de promover: los scripts `verify-mcp.mjs`, `verify-bigzap-counts.mjs` y el servicio auxiliar de auditoría aceptan `PLASYECT_API_TOKEN`, o `PLASYECT_API_USERNAME` y `PLASYECT_API_PASSWORD`. Usar una cuenta autorizada y referencias a secretos. Un token estático vence; para observación continua, utilizar las credenciales de una cuenta dedicada. El servicio MCP conserva su autenticación independiente con token compartido.

## Límite de los permisos

La API principal protege sus lecturas, cambios de entidades y administración. Los datos compartidos del tablero ejecutivo y los agregados de planta sirven a varios módulos; ocultar un módulo no elimina un dato que también es necesario en otro módulo autorizado. El bootstrap elimina las colecciones sin permisos y nunca entrega el directorio de cuentas de acceso. Las acciones de exportación de Producción, Inyección y Banda respetan sus permisos de exportación en la interfaz; los datos descargables ya requieren permiso de lectura en la API.

El servicio OCR separado, configurado por `VITE_OCR_SERVICE_URL`, conserva su propio acceso y sus rutas. Este cambio no constituye una protección de sus endpoints ni cambia su despliegue. Metas, turnos y otros ajustes operativos que ya eran locales siguen siendo locales. Los permisos correspondientes controlan su interfaz; no existe una nueva API de persistencia para esos ajustes.

## Rollback

Conservar las nuevas tablas y su respaldo. No es necesario borrarlas para revertir código. La revisión anterior usa acceso automático: reactivarla también restablece ese comportamiento y requiere decisión explícita del responsable. Si se necesita detener el acceso, preferir restringir el tráfico mientras se corrige la revisión nueva. No atribuir una publicación a un build o a `/health`: verificar login y permisos con usuarios autorizados contra el destino publicado.

## Evidencia local

- Backend: `npm --prefix backend run test -- src`.
- Utilidades del frontend: `npm test`.
- Auditoría BigZap previa: `node --test backend/scripts/audit-bigzap-balance.test.mjs`.
- Tipos y compilación: `npm run lint`, `npm run build`, `npm --prefix backend run build`.
- Flujo visual: API aislada con `MemoryAccessStore` inyectado explícitamente; capturas en `output/playwright/access-control/`. No usa cuentas reales ni hace cambios en producción.

El comando general `npm --prefix backend run test` también descubre un archivo previo de `node:test` bajo scripts; Vitest informa que no contiene una suite. Los comandos anteriores usan el runner de cada grupo. La migración debe verificarse en una base aislada antes de su aplicación; las pruebas locales de identidad utilizan almacenamiento en memoria y no prueban la persistencia real de Postgres.
