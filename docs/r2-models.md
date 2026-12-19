# Modelos 3D en Cloudflare R2

Los GLB no deben descargarse mediante Express/Render. El navegador los pide a R2 directamente; dentro de Discord utiliza el proxy de Discord y su URL Mapping. Render solo sirve la aplicación, la API y el fallback local.

## Flujo

- **Web fuera de Discord:** `https://<dominio-r2>/models/faye-dealer.glb` → R2.
- **Dentro de Discord:** `/r2-models/models/faye-dealer.glb` → proxy de Discord → R2.
- **Solo si R2 falla:** `/models/faye-dealer.glb` → copia local en `dist/models` servida por Render.

Dentro de Discord el tráfico pasa por el proxy de Discord por seguridad; no es una conexión directa del navegador a R2, pero **no consume transferencia de Render**.

## 1. Objetos en R2

Los objetos deben conservar estas claves:

```text
models/faye-dealer.glb
models/noir-table-lamp.glb
```

Configurar en Render, disponible también durante el build:

```dotenv
VITE_R2_PUBLIC_URL=https://pub-27453de32ba14b0b9f9a0553df5682e8.r2.dev/models
```

Después hay que ejecutar de nuevo `npm run build` y reiniciar la aplicación. La URL es pública; no hace falta ninguna key de R2 en el frontend.

La URL `r2.dev` es una URL de desarrollo con límites de tasa. Para producción se recomienda conectar un dominio personalizado al bucket y cambiar `VITE_R2_PUBLIC_URL` por ese dominio, manteniendo la ruta `/models`.

## 2. URL Mapping en Discord

En **Discord Developer Portal → Activities → URL Mappings**, añadir:

| Prefix | Target |
| --- | --- |
| `/r2-models` | `pub-27453de32ba14b0b9f9a0553df5682e8.r2.dev` |

El target no lleva `https://` ni la ruta `/models`: el frontend conserva esa ruta en la petición. Si se usa un dominio personalizado, el target será únicamente su hostname.

El mapping `/r2-models` debe aparecer **antes** que el mapping general `/`, porque Discord evalúa primero las rutas más específicas.

Ejemplo de transformación:

```text
/r2-models/models/faye-dealer.glb
→ https://pub-27453de32ba14b0b9f9a0553df5682e8.r2.dev/models/faye-dealer.glb
```

No hace falta llamar a `patchUrlMappings`: el código ya construye la URL mapeada antes de usar `GLTFLoader`.

## 3. CORS en el bucket

La descarga web directa necesita CORS. En **Cloudflare → R2 → bucket → Settings → CORS Policy**, usar una política como esta para modelos públicos de solo lectura:

```json
[
  {
    "AllowedOrigins": ["*"],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["Content-Length", "ETag"],
    "MaxAgeSeconds": 86400
  }
]
```

Si se prefiere restringir el acceso, sustituir `*` en `AllowedOrigins` por los origins exactos de la web y de desarrollo, por ejemplo `https://app.onrender.com` y `http://localhost:5173`. No se deben incluir barras finales ni rutas en los origins.

Comprobar con un origin real (las peticiones `curl` sin `Origin` no muestran las cabeceras CORS):

```bash
curl -I -H 'Origin: http://localhost:5173' \
  'https://pub-27453de32ba14b0b9f9a0553df5682e8.r2.dev/models/faye-dealer.glb'
```

Debe devolver `200 OK` y una cabecera `Access-Control-Allow-Origin` válida. Sin ella, el navegador rechazará la respuesta y se usará el fallback local.

## 4. Caché

Conviene guardar ambos objetos con estos metadatos al subirlos o actualizarlos:

```text
Content-Type: model/gltf-binary
Cache-Control: public, max-age=86400
```

La antigua cabecera de 24 horas la añadía Express; al eliminar ese proxy hay que configurarla en R2/Cloudflare. En un dominio personalizado también se puede aplicar mediante una Cache Rule.

## 5. Verificación

1. Abrir la web fuera de Discord y comprobar en **Network** que los GLB se descargan del dominio R2, no de Render.
2. Abrir la Activity en Discord y comprobar que las peticiones usan `/r2-models/models/...` en el dominio `*.discordsays.com`.
3. Comprobar que no aparecen peticiones `/models/...` a Render, salvo que se haya forzado un fallo de R2 para probar el fallback.
4. Confirmar en Render que la transferencia de los GLB ha dejado de incrementarse.
