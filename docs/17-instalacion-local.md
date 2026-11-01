# Ejecutar Indecia App en tu computadora

Requisitos: Git, Node.js 24.19 (npm incluido) y Docker Desktop abierto con contenedores Linux, o Docker Engine + Compose en Linux. No hace falta instalar MySQL o Prisma globalmente. En Windows se puede usar PowerShell; no mezclar instalaciones de Node de Windows y WSL en la misma carpeta node_modules.

## Descargar y preparar

```sh
git clone https://github.com/AgusAressi/Indecia_front.git Indecia
cd Indecia
npm ci
npm run setup:local
npm run db:up
npm run db:generate
npm run db:validate
npm run db:migrate
```

Si ya clonaste el repo sin cambios locales: entrar en esa carpeta y ejecutar git pull --ff-only antes de instalar. Si tenés cambios locales, conservarlos y resolver su integración; no usar reset --hard.

setup:local genera archivos privados .env y apps/api/.env y conserva los existentes. Nunca subirlos a Git ni compartirlos. La base de tu computadora es independiente de la base cloud: empieza sin datos ni usuarios. El volumen MySQL conserva datos entre arranques; cambiar contraseñas en .env no cambia automáticamente las de un volumen ya inicializado.

## Crear primer usuario

```sh
npm run auth:bootstrap
```

Ingresar usuario de 3–64 letras/números o . _ @ + -, y una contraseña de 12–128 caracteres. No se muestra en pantalla. El bootstrap funciona únicamente si todavía no existe ningún usuario. No hay credenciales predeterminadas.

## Iniciar

```sh
npm run dev
```

Abrir http://127.0.0.1:5173 en el navegador. Usar ese host exacto: localhost es un origen diferente y exige ajustar PUBLIC_ORIGIN en apps/api/.env. El primer ingreso pide cambiar la contraseña inicial. Desde Usuarios y accesos crear Administrador para la dueña y Vendedor para la vendedora, entregando contraseñas iniciales por medio privado.

Personas permite consultar clientes/proveedores y editar email. Ventas y los demás circuitos siguen pendientes. Este arranque es de desarrollo, no una publicación para usar en el local.

## Próximos arranques y detener

Con Docker abierto: npm run db:up y npm run dev. Para detener aplicación: Ctrl+C. Para detener MySQL conservando datos: npm run db:stop. No ejecutar docker compose down -v: borra el volumen.

Para verificar desarrollo: npm run typecheck, npm test y npm run build. Prueba adicional opcional: npm run test:integration crea cuentas sintéticas identificadas y elimina sus propios registros; solo se permite en base local *_dev.

## Problemas frecuentes

- Puerto 3306 ocupado: puede haber otro MySQL. No detener servicios ajenos a ciegas; ajustar conjuntamente puerto de Compose y DATABASE_URL o detener tu otra instancia si corresponde.
- Error de conexión Docker: iniciar Docker Desktop y esperar a que esté listo; en Linux comprobar permisos del usuario para Docker.
- Origen no permitido al ingresar: usar 127.0.0.1:5173 o configurar PUBLIC_ORIGIN con el origen exacto y reiniciar API.
- PrismaClient no generado: ejecutar npm run db:generate después de npm ci.
- Acceso denegado a MySQL tras cambiar .env: revisar credenciales iniciales del volumen; no borrar el volumen si tiene información que necesitás conservar.
- Contraseña olvidada: no existe recuperación automática en esta versión. No borrar base para recuperar acceso a una instalación con datos.

El repo Indecia_front (antes Indecia) contiene frontend y backend en apps/web y apps/api. No se trasladó código a Indecia_back ni se cambió la selección de repositorios del entorno.
