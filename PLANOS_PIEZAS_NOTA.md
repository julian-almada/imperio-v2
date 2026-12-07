# Nota tecnica: planos de muebles y piezas

Esta nota junta las reglas que ya definimos para volver a traerlas al motor nuevo de planos. La idea es usar esto como base antes de implementar la seccion de revision y descarga de planos.

## Objetivo

- Generar un unico PDF de planos por proyecto, con una pagina por plano.
- Poder revisar los planos antes de descargar el PDF.
- Mantener el plano frontal del mueble y los planos individuales de piezas separados.
- Usar siempre cotas claras, sin superposiciones y con lineas auxiliares livianas.
- Respetar el espesor de placa actual: 18.5 mm.

## Formato general

- Hoja A4 vertical para planos de piezas.
- El plano frontal del mueble puede ir horizontal solo si por tamaño hace falta.
- El margen de hoja debe ser una linea simple, no doble.
- No debe aparecer texto superior como "Plano de pieza" o "Plano frontal".
- Cada proyecto y cada plano debe llevar numero consecutivo de referencia.
- El frente de una pieza se marca con un triangulo chico u otra marca simple, no con una linea larga.

## Rotulo

- El rotulo debe seguir el formato del archivo de referencia `rotulo.xlsx` / `rotulo.pdf`.
- Donde va el logo de la escuela debe ir la imagen del logo de Imperio Muebles.
- Nombre: Almada Julian.
- Denominacion del proyecto: tipo de mueble o nombre del proyecto.
- Denominacion del plano: nombre de la pieza.
- El contenido que estaba entre parentesis en las referencias no debe salir con parentesis en el resultado final.
- El rotulo no debe superponer textos ni logo.

## Plano frontal del mueble

- Debe verse como el plano frontal editable, pero sin bordes redondeados.
- Debe mostrar laterales, piso, techo, estantes, piso de baulera, cajones, ordenador, percheros, botineros y extraibles.
- Las puertas no se muestran en el plano frontal cuando el objetivo es modificar componentes internos.
- En el plano frontal si se puede representar el espesor de placas con doble linea.
- Laterales, piso y techo deben dibujarse como placa de 18.5 mm, no como linea simple.
- Los laterales no deben cortarse al cruzarse visualmente con estantes o piso de baulera.
- Cada lateral debe identificarse en orden numerico de izquierda a derecha.
- Si el techo de ordenador coincide con el piso de baulera, se deja solo el piso de baulera porque cumple ambas funciones.
- No deben superponerse lineas de ordenador, cajonera o divisores.

## Planos individuales de piezas

- En planos de piezas se dibuja la pieza con una sola linea de contorno, no doble.
- Deben tener cota horizontal y vertical.
- Las lineas auxiliares de cota deben llegar exactamente al punto que referencian.
- Las cotas deben ser mas chicas que en el plano editable para evitar superposiciones.
- Si una pieza requiere frente, se marca con simbolo simple.
- Cada pieza debe indicar material/color, cantidad y espesor cuando corresponda.

## Laterales de placard

- Cada lateral tiene lado A y lado B.
- El lado A y el lado B no deben estar mezclados en un solo dibujo.
- Pueden ir en la misma hoja si entran bien, pero como dos dibujos separados.
- Para estantes, piso de baulera, techo de cajonera, piso de cajonera, piso/techo de ordenador y estantes de ordenador:
  - Dos perforaciones por pieza en el lado que corresponda.
  - Diametro: 5 mm.
  - Mostrar el texto `Ø5 mm` una sola vez junto a una perforacion de referencia.
  - La primera perforacion va a 28 mm desde el fondo.
  - La segunda perforacion va a 28 mm desde el frente de la pieza.
  - Ejemplo: estante de 598 mm de profundidad: perforaciones a 28 mm y 570 mm desde el fondo.
  - Ejemplo: estante de ordenador de 596 mm: perforaciones a 28 mm y 568 mm.
  - En altura se mide desde el piso hacia arriba.
  - La perforacion va a la altura de la pieza + 7 mm.
  - Ejemplo: estante a 500 mm: perforacion a 507 mm.
  - Ejemplo siguiente estante: 500 + 18.5 + 500 + 7 = 1025.5 mm.
- Los laterales de ordenador tambien llevan estas perforaciones para sus estantes.

## Percheros en laterales

- Deben marcarse en los laterales que los llevan.
- Van al centro de la profundidad util del lateral interno.
- Primer par de perforaciones:
  - Primera a 60 mm por debajo del elemento superior.
  - Segunda a 25 mm de la primera.
  - Diametro: 2 mm.
- Si hay dos percheros:
  - El segundo va a la mitad del espacio entre el primer perchero y el piso o elemento inferior.
  - Tambien lleva segunda perforacion a 25 mm.

## Piso y techo de placard

Regla especifica para placard.

- En piso y techo se dibuja una linea de perforaciones donde va cada lateral terminal o interno.
- Las cotas de estas perforaciones se toman siempre desde el fondo.
- Sobre cada linea:
  - 50 mm desde fondo: Ø5 mm.
  - 100 mm desde fondo: Ø8 mm.
  - 200 mm desde fondo: Ø8 mm.
  - 50 mm desde frente: Ø5 mm.
  - 20 mm desde frente: Ø8 mm.
- Posicion de lineas:
  - Una a 9 mm del borde izquierdo.
  - Una a 9 mm del borde derecho.
  - Una por cada lateral interno, centrada donde corresponde.
- Ejemplo: placard de 1000 mm con un lateral interno: lineas a 9 mm, 500 mm y 991 mm.

## Estantes

- En el plano del estante deben marcarse perforaciones de 15 mm.
- Una perforacion a 28 mm desde atras.
- Una perforacion a 28 mm desde el frente.
- En cada lado del estante, a 12 mm desde el borde lateral.
- Deben tener cotas claras.

## Cajones

- Los cajones grandes van abajo y los chicos arriba por defecto.
- Debe poder moverse la cajonera completa o cada cajon individual.
- Separacion entre tapas de cajon: 3 mm si no se define otra medida.
- Cajon chico:
  - Laterales y traseras: 100 mm de alto.
  - Tapa/frente: 150 mm de alto.
- Cajon grande:
  - Laterales y traseras: 200 mm de alto.
  - Tapa/frente de placard: 300 mm de alto.
  - En bajo mesada la tapa grande usa regla propia: 285 mm.
- La tapa del cajon queda vinculada al lateral con desfase:
  - El lateral empieza 10 mm mas arriba que la tapa.
  - En cajon chico, el lateral mide 100 mm y la tapa termina 40 mm mas arriba que el lateral.
- En el plano del lateral del cajon:
  - Marcar una linea central donde va la guia.
  - Esto aplica a cajon chico y grande.
- En los laterales del mueble:
  - Marcar la linea de guia a la altura donde corresponde cada cajon.

## Botineros

- Son estantes inclinados 15 grados por defecto.
- El angulo debe poder modificarse.
- La inclinacion es en profundidad: atras sube y adelante baja.
- En vista frontal no debe verse inclinado de costado.
- Llevan frente de botinero:
  - Alto: 50 mm.
  - Ancho: igual al ancho del estante.
  - Va pegado al frente del estante.
  - Debe formar una L con el estante.
- El estante se reduce en profundidad para recibir el frente.
- Deben marcarse las perforaciones laterales considerando la inclinacion.
- Llevan filo en los cuatro lados.

## Estantes extraibles

- Son estantes con frente y trasera.
- El frente y la trasera van pegados a la base del estante, formando una U.
- No deben verse flotando.
- Llevan guias como cajon.
- En los laterales del mueble se marca la guia a la altura correspondiente.
- La guia va al centro del canto del estante de 18.5 mm.
- Llevan filo en los cuatro lados.

## Ordenador

- El ordenador ocupa el ancho total de la celda o subcelda donde esta.
- Si supera 813 mm se convierte en doble segun la regla anterior.
- En la version nueva se definio tambien:
  - Si el ordenador supera 830 mm, puede dividirse en tres con dos laterales intermedios.
  - Los espacios deben quedar iguales por defecto.
  - La separacion entre estantes debe quedar aproximadamente entre 300 y 400 mm, preferentemente hasta 350 mm.
- El lateral de ordenador va desde el elemento inmediatamente inferior hasta el superior.
- No debe superponerse con cajonera, piso de baulera ni estantes comunes.
- Si el techo de ordenador se une con piso de baulera, no se duplica esa pieza.
- Si el piso de ordenador se une con techo de cajonera, no se duplica esa pieza.

## Profundidades

- Con puertas corredizas:
  - Laterales terminales, piso y techo mantienen la profundidad total.
  - Componentes internos quedan 100 mm menos profundos.
  - Deben achicarse desde el frente y quedar pegados al fondo.
  - Ejemplo profundidad 600:
    - Laterales internos: 500.
    - Estantes y piso de baulera: 498.
    - Laterales de ordenador: 498.
    - Estantes de ordenador: 496.
- Con puertas batientes:
  - No se restan los primeros 100 mm.
  - Estantes y laterales de ordenador respetan las diferencias menores definidas.

## Pendientes antes de implementar

- Definir si la revision de planos sera editable o solo visual en esta etapa.
- Definir donde se guardan correcciones manuales de perforaciones.
- Confirmar si todas las reglas de perforacion aplican primero solo a placard o tambien a bajos, alacenas y despenseros.
- Crear el motor de planos desde datos normalizados, no desde pixeles del editor.
- Generar primero vista previa en pantalla y despues PDF.
