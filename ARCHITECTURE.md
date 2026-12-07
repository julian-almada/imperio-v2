# Arquitectura V2

## Modelo principal

La estructura base es:

```text
Proyecto
  Ambiente
    Conjunto lineal
      Modulo / Mueble
        Pieza calculada
```

## Tecnologia elegida

La base actual es web con Vite + React. Es la opcion mas conveniente ahora porque permite:

- Probar rapido en PC y celular.
- Mantener Supabase y trabajo multiusuario.
- Separar pantallas sin duplicar archivos.
- Reutilizar los motores para una futura app de escritorio.

Si mas adelante hace falta una aplicacion instalada en Windows, la mejor salida seria Tauri o Electron usando estos mismos motores. No conviene empezar directo en escritorio porque todavia estamos definiendo reglas de negocio, planos, produccion e inventario.

Esto permite resolver casos reales de cocina, placard o muebles libres:

- Varios muebles pegados entre si.
- Muebles separados dentro del mismo ambiente.
- Laterales vistos o tapados por pared.
- Interior blanco y exterior/frentes de color.
- Materiales agrupados por color para optimizacion de placas.

## Regla de color

El color no deberia depender solamente del tipo de mueble. Depende de la pieza y de si se ve.

Ejemplo:

- Cuatro alacenas pegadas: solo se ven el lateral izquierdo del primer modulo y el lateral derecho del ultimo.
- Si un extremo va contra pared, ese lateral no se ve y queda interior.
- Puertas y tapas de cajon usan color de frente.
- Fondos usan material de fondo.

En V2 se agrega seleccion por pieza:

- Todo el mueble.
- Frentes.
- Lateral izquierdo.
- Lateral derecho.
- Piso / techo.
- Estantes.

La base sigue siendo blanco 18 mm salvo que el usuario cambie una pieza o un mueble completo.

La regla esta en `src/engine/colorEngine.js`.

## Motor de piezas

El motor de piezas no dibuja. Solo devuelve datos:

- item
- largo
- ancho
- espesor
- color
- motivo del color
- cantidad

Despues otros motores pueden usar esos datos para:

- materiales
- precios
- optimizacion de corte
- planos PDF
- inventario

## Inventario

El inventario debe trabajar sobre necesidades calculadas:

- placas por color/material
- herrajes por unidad o paquete
- insumos
- faltantes para compra
- alertas de stock bajo

La primera version esta en `src/engine/inventoryEngine.js`.
