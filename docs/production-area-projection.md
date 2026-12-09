# Producción por área: pantalla y existencias

## Uso

En Producción por Área, **Proyectar** consulta las áreas permitidas por el servidor.
Al seleccionar una, abre su pantalla de proyección con el diseño de los mockups de
Inyección y Banda. **Cerrar proyección** o Escape vuelve al módulo. La vista se
actualiza cada minuto y siempre consulta el día actual de Ciudad de México,
independientemente de los filtros históricos del módulo.

Los permisos `produccion_area.project_<área>` se asignan por rol o usuario en el
editor existente. El endpoint comprueba el permiso en cada consulta y solo devuelve
producción y existencias del área solicitada. No hay credenciales en la URL.

## Cálculos y fuentes

- **Meta del día**: valor guardado para la fecha/área en las metas diarias V3.
  Inyección y Banda comparten los valores del editor ejecutivo. Las otras áreas se
  guardan en el campo `areas` del mismo registro, versión e historial. El editor
  ejecutivo conserva esos valores al guardar. Sin una meta guardada, la proyección
  muestra «Falta fijar la meta»; no adopta silenciosamente el valor base de 3,300.
- **Producción**: pares con salida registrada del área durante hoy, divididos entre
  su meta completa. La cantidad producida puede superar la meta.
- **Avance del día**: minutos laborables transcurridos / minutos configurados para
  el área, en Ciudad de México. Se excluyen huecos y se unen horarios superpuestos.
  Los turnos nocturnos se reparten en el día calendario. Se reutiliza la configuración
  de turnos existente, que actualmente se guarda en el navegador. El fin del turno
  es inclusivo, igual que en Configuración: 06:00–15:59 representa diez horas.
- **Semáforo**: producido / (meta × fracción de jornada transcurrida). Verde desde
  100%; amarillo desde 80% hasta menos de 100%; rojo debajo de 80%. No se evalúa
  antes de iniciar la jornada, sin meta, con errores o con sincronización de más
  de diez minutos. La barra contrasta producción/meta con el avance de la jornada.
- **Cantidad de pares**: snapshot actual de tarjetas `LOTCAB` no canceladas,
  independiente de filtros de producción. No se calcula restando entradas y salidas.
  Almacén=10, Inyección=15, Calidad=20, Aduana=25, Banda=30, Almacén PT=35,
  Terceras=39, Embarque=40 y Facturación/Entregas=50. En los pipelines, Banda
  sigue agrupando 30 y 39. Programación=01 queda fuera de las áreas de producción.

## Almacén PT en V4

- **Pares producidos** cuenta la primera salida `35→40` de cada tarjeta
  programa/lote, con la fecha y hora del escaneo de `AVANCE`. Usa los pares de
  `LOTCAB` y recurre a `PTLOTCAB` cuando la tarjeta ya salió de `LOTCAB`.
- **Pares dentro de la etapa** usa las tarjetas no canceladas con estado 35 en
  el corte actual de `LOTCAB`. Se puede consultar junto a las salidas en el
  ejecutivo, en Producción por Área y en la proyección de Almacén PT.
- Banda cuenta `30→35` o `30→40` desde el 26 de noviembre de 2026 en hora de
  planta. Antes de ese corte conserva su atribución histórica, que incluía
  salidas desde 35. Los totales por área representan pasos de producción, por
  lo que una tarjeta puede contribuir a más de un área.
- La migración `014_almacen_pt.sql` actualiza el mapeo del departamento 35 y
  habilita su proyección en los roles existentes que administran permisos.
  Los demás roles pueden recibir el permiso desde Configuración.

## Integración y publicación

Trabajo preparado en `codex/production-area-screen`, dentro de
`/Users/fukunugget/dev/plasyect-production-area`. Integra la identidad y permisos
existentes en el directorio principal y las metas diarias de la rama V3. Conserva
el componente ejecutivo V3. Publicado el 6 de noviembre de 2026 en
https://t-efficiency.com/dashboards-plasyect-v3/?revision=production-area-20261106.
API activa: `plasyect-api-v3-area-20261106`; reversión: `plasyect-api-v3-00002-sfq`.

La publicación aplicó 010 (acceso), 012 y 013; 011 ya estaba instalada.
El orden de preparación es 010 (acceso), 011 (metas V3),
012 (metas adicionales) y 013 (permisos de proyección), según el estado real del
destino. La 013 inicializa los permisos de roles existentes desde sus permisos de
lectura. Revisar los accesos individuales al preparar el lanzamiento. Conservar
una copia de `access_roles` y las tablas de metas antes de aplicar los cambios.
La reversión de código puede conservar las columnas adicionales sin eliminarlas;
la política de acceso se recupera desde la copia previa si fuese necesario.

## Validación local

- `npm test`: 18 pruebas de cálculos aprobadas.
- `npm --prefix backend test`: 52 pruebas aprobadas, incluidas autenticación,
  selección, revocación de permisos y metas con control de versión.
- `npm run build` y `npm --prefix backend run build`: aprobados.
- El chequeo global de TypeScript conserva 15 errores previos en otras secciones
  de ViewRegistry, comparados contra una copia de la fuente inicial con los mismos
  tipos React. No aparecen errores nuevos del cambio.
- Playwright/Chrome en `http://localhost:3017`, 1600×900 y 390×844. Plugin Browser
  no disponible. Datos de prueba aislados; sin conexión al espejo ni a Firebird.
  Se comprobaron selector limitado por permisos, Inyección 65% vs 60%, Banda 57%
  vs 60%, cambio de meta a 15,000 (52%), existencias separadas, cierre con Escape
  y ausencia de desbordamiento. La pantalla desktop cabe completa a 1600×900.
  Sin errores de aplicación o red; permanece el favicon 404 previo.

Las capturas locales prueban comportamiento y diseño; no acreditan una
conciliación física actual con BigZap ni una publicación en V3.


## Verificación de la publicación

- Inicio de sesión con `admin`, con la contraseña solicitada por el propietario.
  Bootstrap excepcional para esa contraseña inicial, guardada como hash scrypt y
  auditada; la validación normal de alta y cambio de contraseñas conserva 12 caracteres.
- Revocación de un permiso y rechazo 403 comprobados en la revisión candidata;
  política restaurada antes de activarla.
- Migraciones ensayadas con rollback y aplicadas después del respaldo. Se
  conservaron los conteos/sumas de BigZap, RLS y denegación de acceso anónimo.
- Guardado real en Postgres de metas, conservación de otras áreas, historial y
  conflicto de versión: comprobados dentro de una transacción exterior revertida.
- Pantallas completas de Inyección y Banda, móvil, cierre con Escape y cierre de
  sesión: verificados contra la app publicada. Cantidad de pares coincide con
  producción escaneada del día y con la API. La API se contrastó con SQL de lectura.
- Las capturas publicadas muestran el corte observado, con 0 pares escaneados hoy
  en esas áreas y sin metas de hoy guardadas. No se fijaron metas ficticias.
- Página principal, V2 y revisión/tráfico de su API sin cambios.
- Evidencia y archivos para revertir frontend: `output/releases/production-area-20261106/`.
  La copia privada de base y sus metadatos permanecen fuera del repositorio.


## Ajuste de altura de proyección, 6 de noviembre de 2026

Publicado en `?revision=projection-fit-20261106`, commit `d7a4e89`. El contenedor
usa la altura dinámica del viewport, una fila flexible para los indicadores y
tamaños y espacios limitados por la altura disponible. El pie, la barra y el
conteo escaneado quedan visibles sin desplazamiento. En móvil se conservan los
tres indicadores en columnas para mostrar la pantalla completa.

Se reprodujo el fallo anterior a 1440×700: contenido de 863 px y pie fuera de la
ventana. Se comprobaron 24 combinaciones por motor en Chrome y WebKit, con y sin
meta, de 320×568 a 2560×1080. La verificación publicada cubrió cinco tamaños en
ambos motores, incluyendo 1280×500 y 844×390, sin desbordamiento ni errores de
aplicación o red (salvo el favicon previo). Editor y cierre con Escape verificados.
Solo cambió CSS del frontend; no hubo despliegue de API ni cambios de base de datos.
V2 y la página principal conservaron sus HTML. Evidencia y reversión del frontend
en `output/releases/projection-fit-20261106/`.
