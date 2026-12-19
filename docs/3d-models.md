# Guía de modelos 3D (`bebop-lounge`)

Documentación del flujo usado para preparar el modelo 3D de **Faye Valentine (crupier)** y repetirlo rápido con próximos personajes (Spike, Jet, Ed, etc.).

---

## 1. Archivos generados

| Ruta | Uso | Peso |
| :--- | :--- | ---: |
| `public/models/faye-dealer.glb` | Modelo listo para web (`GLTFLoader` + `DRACOLoader`, servido en `/models/faye-dealer.glb`) | **4.32 MB** |
| `models-src/faye-dealer.blend` | Fuente editable en Blender (texturas empacadas + `Hair_Backup` oculto) | **5.42 MB** |
| `Faye.vrm` | Exportación original desde VRoid Studio (VRM 1.0, sin modificar) | **15.06 MB** |
| `faye.jpg` | Imagen de referencia | — |

### Geometría de `faye-dealer.glb`

| Malla | Vértices | Triángulos | Notas |
| :--- | ---: | ---: | :--- |
| `Face` | 4,049 | 7,071 | 57 *shape keys* (morph targets) |
| `Body` | 8,841 | 14,530 | Cuerpo completo, traje, pantalón, zapatos |
| `Hair` | 23,341 | 29,244 | Silueta esculpida + brillo anime en zigzag |
| `Faye_Headband` | 148 | 292 | Vinculada a `J_Bip_C_Head` |
| `Faye_Epaulet_L` / `R` | 236 | 432 | Vinculadas a `J_Bip_L_Shoulder` / `J_Bip_R_Shoulder` |
| **Total** | **36,615** | **51,569** | **140 huesos** (`Armature`), Draco lvl 6 |

---

## 2. Flujo recomendado para el próximo modelo

> **Lección aprendida:** No usar mallas en bruto de IA (ComfyUI/Tripo) para crupieres animados: vienen fusionadas, *non-manifold* y sin UVs ni *shape keys*. **VRoid Studio** (gratis en Steam, corre muy bien en Linux con **Proton Experimental**) entrega topología limpia, rig humanoide, UVs y 57 *shape keys* listos.

1. **Crear la base en VRoid Studio** (sobre todo **cara, ojos, cejas, proporciones y tipo de prenda** — el color se puede retocar después).
   - Activar opciones de optimización al exportar y guardar el `.vrm` (**VRM 1.0**).
   - Guardar también el editable `.vroid` en `models-src/` por si se quiere rehacer pelo/ropa en VRoid.
2. **Importar en Blender** (`bpy.ops.import_scene.gltf(filepath="...")` funciona directo sobre `.vrm`).
   - *Nota:* El importador glTF de Blender **no** aplica el shader `VRMC_materials_mtoon` ni la física `VRMC_springBone` automáticamente; el aspecto toon y los contornos se recrean en Three.js.
   - Si se añade un **VRM Add-on for Blender**, también se podría re-exportar `.vrm` 1.0 conservando `springBone` y `MToon`.
3. **Personalizar texturas y accesorios** (más rápido y limpio que rehacer UV):
   - Duplicar mallas antes de esculpir (`Hair_Backup` oculto).
   - Guardar las texturas originales con `img.save()`, recolorear por máscara de luminancia en Python (PIL + NumPy) preservando sombreado y pliegues, y cargarlas como **nuevos datablocks** (`bpy.data.images.load(..., check_existing=False)`).
   - **Accesorios rígidos** (diademas, hombreras, sombreros, gafas, placas): usar modificador `ARMATURE` con un *vertex group* al `1.0` hacia el hueso correspondiente (`J_Bip_C_Head`, `J_Bip_L_Shoulder`, etc.) **y emparentar el objeto a `Armature`** (`parent_type='OBJECT'`, conservando `matrix_world`) para evitar el bug de inversión de ejes y los avisos del exportador glTF.
   - Ejecutar `bpy.ops.file.pack_all()` antes de guardar el `.blend`.
4. **Exportar a `public/models/<personaje>-dealer.glb`**:
   - Seleccionar **solo** `Armature` + las mallas finales (sin backups ni colecciones ocultas).
   - Opciones clave:
     - `export_format='GLB'`
     - `use_selection=True`
     - `export_yup=True`
     - `export_morph=True` (imprescindible para los *shape keys*)
     - `export_skins=True`
     - `export_animations=False`
     - `export_draco_mesh_compression_enable=True`, `export_draco_mesh_compression_level=6`

---

## 3. Mapa de texturas VRoid (referencia de `Faye.vrm`)

| Material | Textura | Resolución | Contenido |
| :--- | :--- | :--- | :--- |
| `N00_000_00_Face_00_SKIN` | `_04` | 1024×1024 | Piel facial, nariz y labios (boca en `(512, 775)`, nariz en `(512, 644..668)`) |
| `N00_000_00_Body_00_SKIN` | `_10` | 2048×2048 | Piel del cuello, torso y manos |
| `N00_000_00_HairBack_00_HAIR` | `_12` | 1024×1024 | Casquete base/raíz del pelo (¡recordar recolorearlo para que no asome marrón!) |
| `N00_000_Hair_00_HAIR` | `_18` | 512×1024 | Mechones de pelo (`Roughness=0.78`, `Specular=0.15` para look anime) |
| `N00_007_01_Tops_01_CLOTH_01` | `_13` | 2048×2048 | Camisa blanca y cuello |
| `N00_007_01_Tops_01_CLOTH_02` | `_14` | 2048×2048 | Chaqueta/frac, solapas, mangas y 12 botones |
| `N00_007_01_Tops_01_CLOTH_03` | `_15` | 2048×2048 | Lazo/corbata |
| `N00_001_02_Bottoms_01_CLOTH` | `_16` | 1024×1024 | Pantalón |
| `N00_008_01_Shoes_01_CLOTH` | `_17` | 512×1024 | Zapatos |
| `N00_000_00_EyeIris_00_EYE` | `_02` | 1024×512 | Iris |
| `N00_000_00_EyeHighlight_00_EYE` | `_03` | 1024×512 | Brillos oculares |
| `N00_000_00_EyeWhite_00_EYE` | `_06` | 1024×512 | Esclerótica |
| `N00_000_00_FaceBrow_00_FACE` | `_07` | 1024×256 | Cejas |
| `N00_000_00_FaceEyeline_00_FACE` | `_09` | 1024×256 | Pestañas / delineado |
| `N00_000_00_FaceMouth_00_FACE` | `_01` | 512×512 | Interior de la boca / dientes / lengua |

### Paleta aplicada a Faye

- Chaqueta: `#aa284e` (carmín magenta) | Solapas/cuello: `#20191b`
- Botones y placa: `#d8a032` (oro) | Lazo: `#9e1a20`
- Diadema (lineal BSDF): `(0.72, 0.16, 0.28)` | Hombreras (lineal BSDF): `(0.39, 0.024, 0.078)`
- Pelo base: `#2e1b40` | Brillo anime zigzag: `#8a5eb2`
- Piel: multiplicador cálido `(1.01, 0.96, 0.89)` sobre `_04` y `_10`
- Labios: contorno coral-carmín con arco de Cupido, línea oscura `(92, 24, 26)` y brillo blanco

---

## 4. Rig (`Armature`, 140 huesos)

- **Humanoides (`J_Bip_*`, 52 huesos):** `Hips`, `Spine`, `Chest`, `UpperChest`, `Neck`, `Head`, `Shoulder`, `UpperArm`, `LowerArm`, `Hand`, dedos (`Thumb/Index/Middle/Ring/Little`), `UpperLeg`, `LowerLeg`, `Foot`, `ToeBase`.
- **Ojos (`J_Adj_*`, 2 huesos):** `J_Adj_L_FaceEye`, `J_Adj_R_FaceEye` (para *look-at* al ratón/cartas).
- **Secundarios (`J_Sec_*`, 85 huesos):** pelo, pecho y faldones del frac (requieren animación o lógica *spring* en código si se carga como `.glb`).
- **Raíz:** `Root`.

---

## 5. Expresiones: mapeo para `src/components/dealerCharacter.js`

Todos los *shape keys* viven en `Face` (**57 morph targets** + `Basis`):

- `Fcl_ALL_*`: `Neutral`, `Angry`, `Fun`, `Joy`, `Sorrow`, `Surprised`
- `Fcl_BRW_*`: `Angry`, `Fun`, `Joy`, `Sorrow`, `Surprised`
- `Fcl_EYE_*`: `Natural`, `Angry`, `Close`, `Close_R`, `Close_L`, `Fun`, `Joy`, `Joy_R`, `Joy_L`, `Sorrow`, `Surprised`, `Spread`, `Iris_Hide`, `Highlight_Hide`
- `Fcl_MTH_*`: `Close`, `Up`, `Down`, `Angry`, `Small`, `Large`, `Neutral`, `Fun`, `Joy`, `Sorrow`, `Surprised`, `SkinFung`, `SkinFung_R`, `SkinFung_L`, `A`, `I`, `U`, `E`, `O`
- `Fcl_HA_*`: `Hide`, `Fung1*`, `Fung2*`, `Fung3*`, `Short*`

### Combinaciones sugeridas (9 estados del crupier)

| Estado app | *Shape keys* y peso recomendado |
| :--- | :--- |
| `default` | *(todo a `0.0`)* |
| `smirk` | `Fcl_MTH_Fun: 0.65`, `Fcl_BRW_Angry: 0.35`, `Fcl_EYE_Angry: 0.25` |
| `happy` | `Fcl_ALL_Joy: 1.0` |
| `surprised` | `Fcl_ALL_Surprised: 1.0` |
| `wink` | `Fcl_EYE_Close_L: 1.0`, `Fcl_MTH_Fun: 0.85`, `Fcl_BRW_Fun: 0.6` |
| `angry` | `Fcl_ALL_Angry: 0.75` *(al `1.0` la ceja roza la esquina interior del ojo)* |
| `suspicious` | `Fcl_EYE_Angry: 0.55`, `Fcl_BRW_Angry: 0.5`, `Fcl_MTH_Small: 0.35` |
| `jackpot` | `Fcl_ALL_Joy: 0.7`, `Fcl_EYE_Surprised: 0.4`, `Fcl_MTH_A: 0.6` |
| `sleepy` | `Fcl_EYE_Close: 0.65`, `Fcl_BRW_Sorrow: 0.35`, `Fcl_MTH_Down: 0.3` |

*(Parpadeo automático recomendado: interpolar `Fcl_EYE_Close` `0 → 1 → 0` cada 3–6 s cuando el ojo no esté guiñando o cerrado.)*

---

## 6. Notas para integrarlo en Three.js (look anime)

- Instalar `three` (y usar `GLTFLoader` + `DRACOLoader` apuntando al decoder Draco para cargar `faye-dealer.glb`).
- **Look anime (*Cowboy Bebop*):**
  - Convertir materiales a `MeshToonMaterial` con un `DataTexture` `gradientMap` de 2–3 tonos (`NearestFilter`).
  - Añadir contorno (*inverted hull* con `BackSide` en `#181018`, grosor muy fino).
  - Iluminación de casino: foco cálido ámbar/dorado frontal-lateral + luz de borde (*rim*) roja/morada detrás + ambiente morado oscuro.
  - Pose inicial: bajar `J_Bip_L_UpperArm` / `J_Bip_R_UpperArm` desde la *T-pose* y encuadrar de cintura para arriba (cámara `~fov 32` mirando hacia `y ≈ 1.44` en coordenadas Y-up de Three.js).
- **Si hace falta bajar peso (< 2 MB):** reducir `_10`, `_13`, `_14`, `_15` de `2048px` a `1024px` (o `WebP`) y eliminar los polígonos inferiores (`Bottoms` / `Shoes`) si la cámara nunca baja de la mesa.
