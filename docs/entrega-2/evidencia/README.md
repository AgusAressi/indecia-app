# Evidencia de la Entrega 2 (sección 3)

Tomada el 22/12/2026 de la demo pública, `https://indecia-app-production.up.railway.app`, y del repo público
`AgusAressi/indecia-app`. Todos los datos son ficticios. Los nombres de usuario están tapados: van solo en el texto de la
entrega. La venta y la recepción se cargaron a mano y se borran en el reinicio de las 3:00.

| Archivo | Qué muestra | Rol |
|---|---|---|
| `01-login-aviso-demo.png` | Ingreso, con el aviso de demo y del reinicio nocturno | Sin sesión |
| `02-venta-cobro.png` | Revisión de una venta de $ 8.900 en efectivo, con vuelto de $ 1.100 | Vendedora |
| `03-venta-ticket.png` | Ticket de la venta confirmada | Vendedora |
| `04-recepcion-lote-carga.png` | Recepción con cantidad, lote y vencimiento; sin costos a la vista | Vendedora |
| `05-recepcion-lote-confirmada.png` | La recepción registrada, con el lote AC-DEMO-01 | Vendedora |
| `06-vencimientos-tarea-del-dia.png` | Parte de los 7 lotes de la tarea que arma la revisión diaria | Administrador |
| `06b-vencimientos-lotes-producto.png` | El lote recién recibido, marcado "Vence pronto" | Administrador |
| `07-bloqueo-usuarios-demo.png` | "En la demo no se pueden modificar usuarios" | Superadmin |
| `08-ci-publico-verde.png` y `ci-publico.txt` | CI del repo público en verde, commit `763c3d5` | - |
| `09-regla-main.png` y `regla-main.json` | Regla activa de `main`: no se borra ni se fuerza, sin excepciones | - |
| `demo-estado.txt` | `/api/health`, encabezados de seguridad y 401 sin sesión | Sin sesión |
| `x-forwarded-for.txt` | Prueba de IP falsa y su lectura (ver "A verificar en el primer despliegue" del plan) | Sin sesión |

En el CI, `control-publicacion` figura omitido porque solo corre en los PR.
