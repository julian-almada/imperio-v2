# Entrega y pruebas

## Subir la version local

El ZIP local contiene el contenido de `dist`, con `index.html` en la raiz.
Para una carga manual en Netlify, extrae el ZIP y sube esa carpeta. Esta
version no sincroniza datos: la biblioteca queda en el navegador.

## Activar Empresa en ensayo

1. Crea un proyecto Supabase separado del anterior. En su editor SQL aplica
   `001_company.sql`, `002_project_revisions.sql` y
   `003_company_directory.sql`, en ese orden. Estan en `supabase/migrations`.
2. Configura la URL de la app de ensayo como Site URL de Supabase Auth.
   Autoriza explicitamente las URLs adicionales que vayas a usar.
3. En Netlify conecta el repositorio de V2. Si V2 esta dentro de otro
   repositorio, usa `imperio-v2` como directorio base. La configuracion del
   repositorio compila con Node 22 y publica `dist`.
4. Define `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` para la
   compilacion de ensayo y vuelve a desplegar. Para ensayar en la PC, usa
   las mismas variables en `.env.local` y reinicia Vite.

Un ZIP compilado sin esas variables no se conecta al agregarlas despues:
hay que volver a compilar. No incluyas claves de servicio en variables VITE,
en el ZIP o en el repositorio.

## Orden de pruebas

1. Ejecutar `npm test` y `npm run build`. En el SQL Editor de ensayo,
   ejecutar `supabase/company-smoke.sql`: crea datos ficticios dentro de
   una transaccion y revierte los cambios.
2. Con cuentas de ensayo y membresias asignadas administrativamente,
   verificar login y permisos: propietario, editor, lector y cuenta ajena.
   Comprobar que Finanzas sea solo del propietario y que el lector no escriba.
3. Abrir el mismo proyecto en dos perfiles de navegador. Guardar en uno;
   el otro debe detectar la revision vieja y conservar su copia local.
   Probar mensajes privados, chat minimizado, fotos compartidas y la
   persistencia de compras, consumos, ingresos y gastos al recargar.
4. Usar una foto autorizada con medidas e instalaciones confirmadas.
   Generar una propuesta, editar un modulo, exportar el ZIP y comparar el
   plano y el pedido Ottimo con la medida editada. Reimportar el ZIP.

No usar clientes, fotos ni proyectos reales en la prueba de permisos.
Publicar la version de uso general solamente despues del ensayo.
