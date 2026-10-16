# Conector Plasyect para Claude Enterprise

## Alcance

Servicio MCP remoto independiente `plasyect-mcp`, con Streamable HTTP sin sesiones
y respuesta JSON. Todos los usuarios del conector comparten acceso de consulta.
Reutiliza `ErpService`, la misma lógica de datos de la API del dashboard. No monta
sus rutas de autenticación, edición, OCR o chat Gemini; no escribe en BigZap ni
en Postgres. Claude hace el análisis y puede crear presentaciones con sus propias
capacidades de archivos.

El uso de Microsoft en la empresa no requiere una integración con Entra ID para
este alcance. La conexión usa una credencial fija en un encabezado de petición.

## Servicio publicado

- URL para Claude: **https://plasyect-mcp-wjttlfxvua-uc.a.run.app/mcp**
- Proyecto / región: `dashboard-plasyect` / `us-central1`.
- Revisión inicial: `plasyect-mcp-00001-j2w`, verificada con 100% del tráfico.
- Secreto compartido: `PLASYECT_MCP_SHARED_TOKEN`, versión `1`.
- Credencial privada: `/Users/fukunugget/.config/plasyect/mcp/shared-token.txt`.

Verificación del 6 de octubre de 2026 (fecha de México): build del backend,
30 pruebas y `git diff --check` correctos. Cliente MCP oficial conectado por
HTTPS, las once herramientas invocadas, recurso y prompt consultados; rechazo
sin credencial y con credencial incorrecta. Comparación contra la API del
dashboard: WIP y pares/lotes por etapa coinciden. La última corrida reportó
`ok` y `finished_at=2026-10-07T00:59:10.268Z` (UTC); es evidencia de ese momento,
no una garantía de frescura futura.

La API permaneció en `plasyect-api-00029-5zh`, con 100% del tráfico. Queda pendiente
el registro y prueba desde la organización Claude Enterprise del cliente y la
generación de PPTX desde su cuenta.

## Conectar desde Claude Enterprise

Un Owner, Primary Owner o administrador con el permiso correspondiente debe:

1. Abrir **Organization settings → Connectors → Add → Custom → Web**.
2. Nombre: **Plasyect**.
3. URL: **`https://plasyect-mcp-wjttlfxvua-uc.a.run.app/mcp`**.
4. Configurar acceso con **credencial fija**, sin inicio de sesión OAuth por usuario.
   Si la pantalla ofrece **No sign in**, seleccionar esa opción y configurar el
   encabezado en el siguiente paso; el servidor sí exige la credencial compartida.
5. En **Request headers**, agregar:

   | Nombre | Valor |
   |---|---|
   | `Authorization` | `Bearer TOKEN_COMPARTIDO` |

   Sustituir `TOKEN_COMPARTIDO` por el contenido del archivo privado
   `~/.config/plasyect/mcp/shared-token.txt`. No usar `JWT_SECRET`, credenciales de
   Microsoft, Gemini ni la contraseña de Postgres.
6. Guardar el conector. Los empleados lo encontrarán en **Customize → Connectors**;
   cada uno lo conecta y activa en su conversación.
7. Para obtener PPTX/PDF, habilitar las capacidades de creación de archivos de
   Claude según la configuración de la organización.

No se descarga ni instala un servidor en cada equipo. Los conectores remotos se
comunican desde la infraestructura de Anthropic, incluso al utilizar Desktop.

Referencias oficiales:

- [Conectores remotos y credenciales fijas](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)
- [Creación de archivos y presentaciones](https://support.claude.com/en/articles/12111783-create-and-edit-files-with-claude)

## Herramientas

Todas están anotadas como consulta, sin acciones destructivas.

| Herramienta | Datos |
|---|---|
| `plasyect_obtener_definiciones` | Fuente y significado de indicadores, límites |
| `plasyect_consultar_resumen` | Resumen ejecutivo del periodo y estado operativo actual |
| `plasyect_consultar_produccion` | Producción por área/modelo, totales filtrados y páginas |
| `plasyect_consultar_pipeline` | WIP actual y lotes/pares por etapa |
| `plasyect_consultar_pedidos` | Pipeline comercial, cliente, OC, modelo y riesgo |
| `plasyect_consultar_lotes` | Pipeline actual de lotes, filtros y páginas |
| `plasyect_consultar_lote` | Tarjeta individual `PROGRAMA-LOTE`, pedidos y movimientos |
| `plasyect_consultar_movimientos` | Escaneos del periodo, máximo 500; señala posible truncamiento |
| `plasyect_consultar_modelos` | Desempeño por modelo en el periodo |
| `plasyect_consultar_catalogos` | Clientes, modelos, departamentos, líneas y combinaciones |
| `plasyect_consultar_sincronizacion` | Estado y fechas de la última corrida |

Las fechas son `YYYY-MM-DD`, inclusivas, con máximo 366 días. Omitir ambas fechas
consulta hoy en `PLANT_TZ` (por defecto `America/Mexico_City`). Las listas
paginadas entregan `total`, `offset`, `limit` y `nextOffset`; seguir este último
hasta `null`. Los filtros por texto ignoran mayúsculas y acentos.

Los snapshots se comparten durante un máximo de 30 segundos para reducir carga.
Se incluye la fecha de consulta del snapshot y la última sincronización ERP.

**Semántica:** WIP y pedidos son el estado actual, aunque la consulta incluya un
periodo pasado. Producción por área representa pares escaneados; sumar áreas no
demuestra pares únicos terminados. Si `qualityAvailable=false`, los valores de
defectos no representan mediciones reales. Un periodo vacío no demuestra
producción cero. El riesgo de entrega es el cálculo del dashboard, no una
predicción validada. Revisar la herramienta de sincronización: `lastSync` por sí
sola no demuestra que la última corrida haya terminado correctamente.

El recurso `plasyect://definiciones` y el prompt MCP `presentacion_ejecutiva`
complementan las herramientas. Las herramientas son el camino principal para
Claude, aunque su interfaz no muestre recursos o prompts.

## Desplegar

Desde la raíz del repositorio:

```bash
npm --prefix backend ci
npm --prefix backend run build
npm --prefix backend test
npm --prefix backend run mcp:deploy
```

El script usa por defecto `lf.bedia@gmail.com`, proyecto `dashboard-plasyect`,
región `us-central1`, API origen `plasyect-api` y destino `plasyect-mcp`.
Todos pueden configurarse mediante `GCP_ACCOUNT`, `GCP_PROJECT_ID`, `GCP_REGION`,
`PLASYECT_API_SERVICE` y `MCP_CLOUD_RUN_SERVICE`. No cambia la configuración activa
de gcloud, billing, migraciones ni el servicio API. Necesita permisos para
Cloud Build/Run, crear el secreto dedicado y asignar acceso a la identidad runtime.

Se crea `PLASYECT_MCP_SHARED_TOKEN` una sola vez y se monta su versión numérica.
Los siguientes despliegues reutilizan la última versión habilitada. La conexión
ERP y los parámetros de planta se copian del servicio API mediante referencias a
Secret Manager. No se montan claves JWT o Gemini. Se usan máximo tres instancias,
concurrencia diez y 512 MiB por instancia.

El contexto de build contiene solo el backend y `Dockerfile.mcp`. No sube `.env`,
credenciales locales, archivos de conexión ni el resto del repositorio.

El script conserva archivos privados (permisos 600) en `~/.config/plasyect/mcp/`:

- `connection.env`: URL y ruta del archivo del token.
- `shared-token.txt`: credencial para el administrador de Claude.
- `api-before-*.json`: referencia de la API y su tráfico antes del despliegue.
- `mcp-before-*.json`, si existía: configuración/tráfico anterior para rollback.
- `mcp-after-*.json`: revisión y configuración desplegadas.

## Verificar la conexión real

```bash
set -a
source "$HOME/.config/plasyect/mcp/connection.env"
set +a
export PLASYECT_API_URL="https://plasyect-api-wjttlfxvua-uc.a.run.app"
npm --prefix backend run mcp:verify
```

El verificador usa el SDK oficial como cliente: inicializa, descubre herramientas,
consulta datos reales, recurso y prompt; comprueba rechazos sin credencial y
compara WIP y pares/lotes por etapa contra la API del dashboard. Puede consultar
otro periodo con `MCP_FECHA_INICIO` y `MCP_FECHA_FIN`.

Esta prueba demuestra el protocolo y la consulta remota; la aceptación desde
Claude se completa después de agregar el conector en la cuenta Enterprise:

1. «Consulta las definiciones y la sincronización. ¿De qué fecha son los datos?»
2. «¿Cuántos pares están en proceso y cómo se distribuyen por etapa?» Comparar con
   el dashboard dentro del mismo snapshot de sincronización.
3. «Lista los pedidos vencidos y sus identificadores.»
4. «Prepara una presentación de seis diapositivas de la semana pasada. Identifica
   la fuente, la fecha de actualización y separa producción del periodo de WIP actual.»

No declarar confirmada la generación de PPTX ni la instalación en Enterprise
hasta realizar estos pasos en la organización del cliente.

## Actualizaciones y rollback

Actualizar el backend MCP, ejecutar build/tests/verificador y repetir `mcp:deploy`.
Para restaurar una revisión anterior del MCP:

```bash
gcloud run services update-traffic plasyect-mcp \
  --to-revisions=REVISION_ANTERIOR=100 \
  --project=dashboard-plasyect --region=us-central1 --account=lf.bedia@gmail.com
```

En el primer despliegue, desactivar el conector en Claude o eliminar únicamente
`plasyect-mcp` revierte su incorporación. El dashboard/API permanece separado.

Para cambiar la credencial: agregar una nueva versión al secreto dedicado,
redesplegar el MCP y actualizar el encabezado guardado en Claude. No rotar los
secretos de la API como parte de esta operación.
