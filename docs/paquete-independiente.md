# Actualizar solo Imperio V2

1. Extraer el ZIP en una carpeta nueva llamada `Imperio-V2`, fuera de la
   carpeta anterior. Al abrirla, `package.json` y `netlify.toml` deben estar
   al mismo nivel que `src`, `public` y `netlify`.
2. En el repositorio **julian-almada/imperio-v2**, rama `main`, elegir
   **Add file > Upload files**. Arrastrar el contenido extraido, no el ZIP ni
   la carpeta contenedora. Confirmar con **Commit changes**. Si ya se usa un
   clon de ese repositorio, tambien se puede superponer el contenido ahi y
   publicar el commit desde Git.
3. El sitio de Netlify ya vinculado a ese repositorio vuelve a compilar.
   Comprobar que el despliegue indique **Published**. No crear otro sitio:
   asi se mantienen la URL y las variables que ya tiene configuradas.

El paquete no incluye claves, configuracion local, dependencias instaladas
ni archivos de la version anterior. No requiere volver a ejecutar migraciones
ya aplicadas para usar estos cambios de cocina.
