# Personas: importación aprobada y email de contacto

## Decisiones aplicadas

Se respetan los IDs elegidos expresamente: 180976, 191224, 187400, 174244 y 171187. El último corresponde a la fila222, aunque no sea el último del par: prima la selección explícita del usuario sobre el orden del archivo. No se publican nombres, documentos, teléfonos ni filas originales en este repositorio.

Resultado: **285 personas**, con **232 perfiles cliente**, **139 proveedor** y **86 con ambos perfiles** (146 solo cliente y53 solo proveedor). Se usan los datos/perfiles del registro conservado, sin unir automáticamente perfiles o documentos de la fila descartada.

Todas las personas quedan activas. Los clientes quedan habilitados para cuenta corriente; lista de precios sin asignación. No se importan saldos, cuotas, historial, usuarios de acceso ni permisos del sistema viejo. Los cinco IDs descartados conservan alias hacia la persona elegida para correspondencias futuras; esto no convierte automáticamente una operación histórica de proveedor en operación de cliente. Si el histórico necesita un perfil excluido, revisarlo antes de migrar ese circuito.

Person.email ya existía y ahora admite hasta254 caracteres. Se deja nulo porque el archivo no trae correos de contacto; no se usan campos de autenticación del origen. Se puede completar desde Personas → Editar email. No es una suscripción ni una autorización automática para campañas; marketing se diseñará después.

## Implementación

Migración aditiva 202611010002_personas_import: campos de persona para conservar contacto/fiscal de origen y tablas de lote/filas/correspondencias. La evidencia fuente identificable queda solo en almacenamiento privado y base de datos local, sin endpoints de consulta pública ni acceso del vendedor al staging. Los campos de acceso (contraseña, usuario, email/permisos de autenticación) se omiten del staging.

El importador acepta únicamente el archivo aprobado por SHA-256. Lee sus tres arrays, valida identificadores y totales y utiliza las selecciones aprobadas. Es transaccional: o entra el lote entero o se revierte. El lote se bloquea para concurrencia; repetirlo devuelve already-applied y no pisa cambios de email posteriores. Otra fuente o referencias previas incompatibles requieren revisión, no actualización automática.

La CLI por defecto solo muestra dry-run, sin abrir conexión de importación. --apply es explícito y se limita a una base local *_dev. El archivo de datos debe estar fuera del checkout; no se sube a GitHub. No hay importación pública por HTTP.

## Uso en tu computadora (PowerShell)

Tu base local es independiente de la base del entorno. La importación ya se ejecutó en la base cloud de desarrollo para validarla, pero **no se ejecutó remotamente en tu computadora**. No se sobrescriben los tres usuarios que creaste.

Guardar el archivo original personas.txt, sin editarlo, en Descargas o cualquier carpeta fuera del repo. Con Docker Desktop abierto, detener npm run dev con Ctrl+C, entrar en tu carpeta Indecia y ejecutar uno por uno:

```powershell
git pull --ff-only
npm ci
npm run db:up
npm run db:generate
npm run db:migrate
npm run people:preview -- "$HOME\Downloads\personas.txt"
npm run people:apply -- "$HOME\Downloads\personas.txt"
npm run dev
```

Cambiar únicamente la ruta si guardaste el archivo en otra carpeta. Si un comando falla, no seguir con el siguiente. dry-run debe mostrar sourceRows290, people285, customers232, suppliers139, both86 y excludedRows5. apply importa; una repetición debe indicar already-applied, sin duplicados. No ejecutar bootstrap de nuevo: tus cuentas ya existen.

Ingresar como Agustín o la dueña y abrir Personas: listado de285, búsqueda, filtro cliente/proveedor y edición de email. La vendedora consulta los232 perfiles cliente; no puede editar proveedores sin perfil cliente accediendo por ID. Ninguna respuesta incluye saldos, autenticación o datos crudos del importador.

## Validación de esta entrega

Typecheck y compilación de ambos proyectos pasan. Quince pruebas (13 API y2 cliente) cubren autenticación, permisos de Personas, validación de email y parser/selección de duplicados. La importación real en MySQL de desarrollo reconcilió285 personas/232clientes/139proveedores,290 referencias y5 alias. Segunda aplicación no duplicó datos. No se crearon movimientos ni saldos ni usuarios de acceso.

Integración real y Chromium confirmaron listado de285/232según rol, filtro proveedores139, búsqueda, edición/borrado de email y vista móvil sin desbordamiento. Reimportar no pisó un email editado. Los cambios de prueba y cuentas temporales se revirtieron; las personas aprobadas se conservaron. La revisión operativa en tu computadora queda pendiente; Productos continúa después de revisar Personas.

En PowerShell algunos wrappers npm pueden consumir --apply y ejecutar solo dry-run. Los comandos people:preview/people:apply incluyen el modo dentro del script y solo reciben la ruta. Confirmar mode=applied o already-applied; dry-run no inserta datos. Alternativa directa desde raíz: node --env-file=apps/api/.env --import tsx apps/api/src/imports/personas-cli.ts RUTA --apply.
