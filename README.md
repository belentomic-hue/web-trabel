# trabel

Un atlas de viajes en blanco: cada persona agrega sus viajes, y aparecen en un globo hecho de guiones.

**Página:** https://belentomic-hue.github.io/web-trabel/

- Funciona sin cuenta (guarda en el navegador) o con cuenta (guarda en Supabase, igual en todos los dispositivos).
- Es una página estática, sin compilación: `index.html`, `style.css`, `script.js` y `assets/`.
- `nube.js` tiene la dirección y la clave pública de Supabase. Es normal que esté a la vista: las reglas de `supabase/esquema.sql` hacen que cada persona solo pueda leer y escribir lo suyo.

## Créditos

Planos: © colaboradores de OpenStreetMap (ODbL), vía Overture Maps; relieve de Terrain Tiles. Tierra y fronteras: Natural Earth. Ciudades: GeoNames (CC BY 4.0). Cliente: supabase-js (MIT).
