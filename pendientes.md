# Pendientes de cierre

## Muebles: retomar esta tarde

1. Bajo con puertas: confirmados cuerpo de 720, patas de 100, travesanos de 80, fondo clavado con retiro de 3 por borde y estante con retiro 10 (29 con fondo encastrado). Pendiente: definir la union superior si se quiere fondo encastrado sin techo entero y extender el fondo encastrado a los demas tipos.
2. Bajo cajonera: confirmar combinaciones, altos de tapas y separaciones. Los planos reutilizan puntos de guias del placard y muestran la linea de referencia. Bajo para pileta: mismo armado que el bajo comun.
3. Alacena: un estante por vano, dos colgadores y, desde 900 mm, lateral interno y tres colgadores. Queda definir como se monta el tercer colgador segun el herraje. Alturas confirmadas: armario 1400 + sobrearmario 500 = despensero 1900; con sobredespensero 350 llegan a 2250. Brazo amortiguador pendiente de ficha. Porta horno: entrepisos fijos a 720 y 1270, sin perforaciones de regulacion en las placas; ventilacion de horno y microondas diferida segun equipo.
4. Esquinero ciego: revisar PDF y apertura con el vecino; ajustar mecanizados cuando este la ficha de Bisagra 180. Segunda variante: pedir croquis en planta con frente fijo, acceso y union entre paredes.
5. Sobrearmario: mecanizado pendiente de la ficha del brazo. Isla doble: decidir interior comun o separado. Mueble libre: partir de un caso real con croquis o foto y medidas.
6. Placares: definir prioridad cuando una bisagra coincide con cajonera y que ajustes puede proponer la app ante salientes. Preparar pruebas con esas reglas.

Despues de definir cada modelo, comprobar que el editor, el despiece, los planos,
el 3D y los herrajes coincidan. Arrancar por el bajo con puertas sin repetir las
reglas de acabado ya acordadas. No hace falta esperar las fichas de herrajes
pendientes para avanzar con otros modelos.

## Forma de trabajo

- Completar el bloque en curso y ejecutar las pruebas sin pedir confirmacion para cada subpaso. Informar resultados y limites al cierre del bloque.
- Consultar solo si falta una decision que cambia el resultado, un permiso imprescindible o al pasar a un bloque distinto.
- Dejar aca las revisiones visuales que el usuario quiere hacer cerca del cierre; no pedirlas en cada entrega.

- Revisar visualmente los PDF y planos cerca del cierre; incluir las referencias de cierre de la mocheta.
- Agregar recomendaciones de mueble, medidas aproximadas, colores, puertas y herrajes a partir de una foto. Separarlas de las medidas de fabricacion.
- Agregar tutoriales breves por seccion en la primera visita, con opcion de volver a abrirlos.

## Ruta de cierre

- Diferido del bloque 1: ajustar piezas estructurales y otros modelos ante interferencias, y validar el recorrido fisico completo de herrajes.
- Sobrearmario: el brazo amortiguador figura en herrajes; falta su mecanizado hasta tener la ficha del modelo elegido.

1. Diseno: la propuesta por foto ya admite pared principal y lateral, bajos y alacenas, y reserva holgura en L. Falta recomendar esquineros, despenseros y porta hornos, y completar la validacion de interferencias estructurales y herrajes. Los modulos de cocina anchos se dividen en modulos menores, no se resuelven con mas de dos puertas por modulo.
2. Fabricacion: verificar visualmente la segunda lamina del placard en el PDF exportado. Comprobar el ZIP, el pedido Ottimo, los herrajes y los archivos de maquinas en pruebas de software. Revisar sugerencias de consumo que no coincidan con el inventario.
3. Presentacion: el 3D de cocina en L y los acabados por modulo ya pasaron pruebas de navegador. Falta comprobar el vestidor con varios placares, la alineacion sobre fotos reales y el uso en un telefono fisico. Render fotorealista: diferido.
4. Trabajo compartido: el login y el rol Propietario fueron comprobados en la app publicada. Falta validar permisos y persistencia con otras cuentas, fotos y chat privado. La confirmacion de fabricacion y cobro esta implementada localmente: aplicar 004 en ensayo y probar dos confirmaciones simultaneas antes de publicar. Falta gestionar usuarios y roles desde Empresa.
5. Entrega: completar el tutorial guiado por controles y verificar el recorrido publicado en PC, tablet y telefono, incluida la recuperacion de una copia en otro navegador.

## Comprobaciones en entorno real

- Movil fisico: abrir la vista previa en la misma red, cargar una foto con Tomar foto, asociarla a una pared, calibrar dos puntos de ancho y dos de alto, y exportar el proyecto. Abrir ZIP y PDF desde Descargas o Archivos. El editor tactil y el visor ya pasaron en Chrome emulado; no confundir eso con una prueba de camara real.
- Interferencias: el esquinero comprueba la hoja movil (no el frente fijo). El editor estima cruces entre puertas batientes y cajones de distintas paredes o isla de una cara, muestreando una apertura simultanea. Pendiente ampliar a elevables, doble frente y aperturas independientes, y definir prioridad bisagra/cajonera de placard.

- Importar el proyecto.json del ZIP en otro navegador y revisar que recupera fotos, paredes asociadas y planos guardados.
- Probar la generacion de imagenes con el servicio habilitado y una foto autorizada.
- El traslado por JSON no sincroniza datos: comprobar por separado los proyectos compartidos y sus fotos con dos sesiones.
- Los ajustes de planos del almacenamiento global anterior no se asignan automaticamente a un proyecto; no se conoce a que proyecto pertenecian.

## Render fotorealista: diferido

1. Revisar en OpenAI Platform si el ultimo error de facturacion proviene de saldo agotado o de un limite de gasto. No comprar credito sin comprobarlo. La facturacion de API es independiente de ChatGPT.
2. Proteccion implementada localmente y probada con servicios simulados: la funcion verifica la sesion de Supabase y exige membresia propia de propietario o editor. Antes de cargar una clave con saldo, publicar y comprobar el rechazo de llamadas sin permiso. Las dos variables VITE_SUPABASE deben estar disponibles tambien en el alcance Functions.
3. Crear una clave en el proyecto de API correcto y cargarla solo en Netlify como `OPENAI_API_KEY`, con alcance Functions y contexto Production. No compartirla ni guardarla en GitHub. Volver a desplegar.
4. En el sitio publicado, generar un render con una foto autorizada y comprobar que aparece y se descarga correctamente.
5. Guardar el ultimo render exitoso con el proyecto para poder volver a mostrarlo y descargarlo sin consultar al proveedor. Una generacion nueva sigue requiriendo un servicio disponible.
6. Revisar visualmente el conjunto en el editor y el visor 3D, y comprobar que la perspectiva del placard sale como segunda lamina del PDF, entre el frontal y el despiece.
