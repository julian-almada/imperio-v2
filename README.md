# Imperio Muebles System V2

Aplicacion React para presupuestar, modular y preparar produccion de muebles a medida.

## Tecnologias

- React 18 para la interfaz.
- Vite para desarrollo local y build.
- JavaScript modular para motores de materiales, optimizacion, precios y planos.
- CSS propio con la paleta de Imperio Muebles.
- LocalStorage para guardado local de prueba.

## Carpeta correcta

La carpeta del proyecto nuevo es:

```text
imperio-v2
```

Para trabajar desde otra PC o notebook, abri esta carpeta en Codex, VS Code o la terminal.

## Instalar en una PC nueva

Requisitos:

- Node.js instalado.
- Git instalado, si vas a clonar desde GitHub.

Comandos:

```bash
npm install
npm run dev
```

Despues abrir:

```text
http://127.0.0.1:5173/
```

## Build para subir

```bash
npm run build
```

La carpeta generada para hosting es:

```text
dist
```

## Subir a Netlify

Este proyecto ya incluye `netlify.toml`.

Configuracion:

- Build command: `npm run build`
- Publish directory: `dist`

## Que no se sube a GitHub

El archivo `.gitignore` evita subir:

- `node_modules`
- `dist`
- logs
- archivos `.env`
- caches locales

## Estado actual

Incluye:

- Home y ficha de trabajo.
- Editor de placard con piezas movibles.
- Render 3D basico.
- Materiales y herrajes.
- Optimizacion de placas y fondos.
- Carga de lista de precios.
- Presupuesto con mano de obra y recargo.
- Vista de planos con reglas desplegables.
- Vista previa editable inicial de planos de piezas.

Pendiente principal:

- Exportar la vista editable de planos a PDF final.
- Completar reglas especificas de planos para cada pieza.
- Persistencia real compartida entre usuarios cuando conectemos base de datos.
