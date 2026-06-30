# Visor de Planos

Visor web de planos en PDF con:

- **Panel de planos a la izquierda** (siempre visible) para navegar entre hojas.
- **Reconocimiento de los vínculos internos del PDF**: los hipervínculos entre
  planos son clicables y sincronizan el panel.
- **Botón "Ver 3D"** que abre el modelo 3D (vista por defecto de Revit).
- **Botón "Volver"** que regresa al plano desde el que se abrió el 3D.

Este repositorio **es el sitio desplegado**: su contenido se sirve tal cual con
GitHub Pages. Los planos y el modelo están en [`data/`](data/) y se describen en
[`data/manifest.json`](data/manifest.json).

## Estructura

```
index.html            Interfaz del visor
css/ js/              Estilos y lógica
vendor/               PDF.js y Three.js (locales, sin CDN)
data/
  manifest.json       Lista de planos (número, nombre, página, modelo)
  planos.pdf          PDF multipágina con los planos
  model.glb           Modelo 3D (vista por defecto de Revit)
```

Para actualizar los planos basta con reemplazar los ficheros de `data/` (lo hace
el plugin de Revit) y volver a publicar.
