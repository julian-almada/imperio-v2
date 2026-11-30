# Actualizar y separar Imperio V2

## Actualizar Netlify

V2 tiene su propio repositorio: https://github.com/julian-almada/imperio-v2.
El proyecto de Netlify conectado a ese repositorio es `ornate-daffodil-020650`.
No modificar el repositorio ni el despliegue de la aplicacion anterior.

1. Si vas a publicar la seccion de fabricacion y cobros, aplicar primero
   `supabase/migrations/004_manufacturing.sql` donde todavia no este aplicada.
   No volver a ejecutar 001, 002 y 003. La prueba simultanea sigue pendiente en ensayo.
2. Actualizar `main` del repositorio de V2 con el codigo fuente, no con un ZIP sin extraer.
   El `package.json` y el `netlify.toml` deben quedar en la raiz del repositorio.
3. Revisar el deploy en Netlify. Debe indicar Published.
   Las variables existentes del sitio se conservan.
4. No cargar `OPENAI_API_KEY` hasta verificar el control de acceso en la funcion publicada.
   Las variables publicas de Supabase tambien deben estar disponibles con alcance Functions.

El esquinero ciego se agrega desde el selector de modelos de cocina. Elegir bajo
o alacena, derecho o izquierdo, en la pared correspondiente. El frente fijo va
superpuesto por fuera, sin bisagras. La hoja movil lleva Bisagra 180.

## Separar la carpeta sin tocar la web

La carpeta interna V2 tiene su propio `.git`. Despues de subir los cambios, clonar
el repositorio de V2 en una carpeta independiente, por ejemplo `Documents/Imperio-V2`.
Instalar dependencias con `npm ci` y arrancar con `npm run dev`.

No borrar la ubicacion anterior hasta comprobar el clon. Los ajustes locales
ignorados por Git se configuran por separado. Los datos que viven solo en el
navegador no viajan con la carpeta: exportar los proyectos importantes y conservar
el mismo origen local (protocolo, host y puerto) para seguir usando sus datos.
Clonar no modifica Netlify, su URL ni Supabase.
