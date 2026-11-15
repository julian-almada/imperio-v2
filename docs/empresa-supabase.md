# Empresa en V2

La migracion `supabase/migrations/001_company.sql` prepara tablas exclusivas de V2. No cambia las tablas ni las politicas de la version anterior. No ejecutar en produccion antes de probar en una instancia de ensayo.

## Acceso

- Una cuenta autenticada no entra a una empresa hasta que se registra su membresia.
- Propietario: lectura y edicion operativa, con acceso a finanzas.
- Editor: proyectos, mensajes e inventario; sin acceso a finanzas.
- Lector: lectura operativa; no puede escribir.
- Los mensajes directos solo son visibles para autor y destinatario, incluso dentro de una misma empresa.
- La interfaz actual guarda las fotos y su alineacion en los datos privados del proyecto, protegidos por las mismas politicas que la ficha. El bucket privado de la migracion queda reservado para separar los archivos del JSON mas adelante.
- La provision inicial de empresa y miembros es administrativa. No hay altas publicas de membresias.

## Antes de habilitar el acceso compartido

1. Aplicar las migraciones 001, 002 y 003 en orden en un Supabase de ensayo. Configurar `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` antes de compilar.
2. Probar propietario, editor, lector, cuenta sin membresia y dos empresas aisladas. Verificar proyectos, mensajes directos, fotos y finanzas.
3. Probar dos editores guardando la misma revision: el segundo guardado debe informar el conflicto. La ficha local debe conservar sus cambios.
4. Probar mensajes generales y privados, avisos de mensajes nuevos dentro de Comunicaciones, y movimientos de inventario y finanzas vinculados a proyectos.

No utilizar una clave de servicio en el navegador ni copiar configuraciones privadas al repositorio.

La prueba `supabase/company-smoke.sql` usa cuentas ficticias y revierte sus cambios.
Comprueba las politicas en la base y un guardado con revision obsoleta. No reemplaza
la prueba con dos sesiones de navegador ni la recuperacion visual de una foto.
