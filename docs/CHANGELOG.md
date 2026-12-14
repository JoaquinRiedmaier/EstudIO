# Version 1.5.9 (2026-12-14)
- **Nueva Funcionalidad:** **Barra lateral de Índice (Tabla de Contenidos):** Esquema jerárquico automático de títulos (`H1`–`H3`) en el editor TipTap con seguimiento activo al desplazarse, salto suave a secciones, botón para mostrar/ocultar en la barra de herramientas y paletas dedicadas para tema claro y oscuro.
- **Nueva Funcionalidad:** **Buscar y Reemplazar (`Ctrl+F` / `Ctrl+H`):** Barra flotante minimalista dentro del editor con contador de coincidencias, navegación anterior/siguiente, filtros de mayúsculas (`Aa`), palabra completa (`\b`) y expresiones regulares (`.*`), más reemplazo individual o masivo.
- **Nueva Funcionalidad:** **Alineación de texto:** Selector compacto en la barra de herramientas para alinear párrafos y títulos a la izquierda, centro, derecha o justificado (`Ctrl+Shift+L/E/R/J`), conservando la alineación al guardar en Markdown.
- **Nueva Funcionalidad:** **Arrastrar y soltar archivos en el editor:** Permite soltar imágenes (guardadas automáticamente en `.recursos/`) y archivos `.md` o `.txt` directamente sobre el apunte en la posición deseada, con indicador visual de zona de soltado.
- **Mejora:** **Experiencia de escritura en TipTap:** Se incorporó placeholder contextual al iniciar un apunte, barra de estado sutil con contador en vivo de palabras y caracteres, cursor de soltado acentuado y preservación visual de la selección al usar la barra de búsqueda.


# Version 1.4.9 (2026-11-22)
- **Nueva Funcionalidad:** Modo nocturno rediseñado con estética de escritorio clásico. Los fondos ahora usan un verde pizarra profundo (#1e221f) y un asfalto cálido (#242825) en lugar del negro o gris oscuro tradicional, simulando el ambiente de una biblioteca de noche. El panel lateral y las tarjetas de materias se diferencian con un tono apenas más claro (#2a2f2b) y bordes verdes grisáceos sutiles, sin sombras proyectadas. El texto principal cambió a un color pergamino/crema suave (#dcd8cf) para reducir la fatiga visual en sesiones de estudio prolongadas. El acento pasó de un salvia iluminado a un verde musgo/salvia mate (#4a6b58), evocando el cuero verde de un escritorio antiguo. Dentro del editor Tiptap, el código inline usa terracota suave, los resaltados mostaza viejo translúcido y las citas un fondo musgo muy sutil, manteniendo la información importante legible dentro de la estética apagada y cuidada.
- **FIX:** Linux (WebKitGTK): se habilita DMABUF (`WEBKIT_DISABLE_DMABUF_RENDERER=0`) y se usa `GDK_BACKEND=x11` por defecto (respetando overrides del usuario) para mejorar la fluidez en pantalla completa y el desplazamiento sin viewport negro.
- **FIX:** Indentación en el editor (TipTap + persistencia Markdown): Tab dentro de listas anida/desanida el elemento con nodos reales (sobrevive al guardar como Markdown); fuera de una lista, Tab ya no inserta un tabulador de texto que se perdía al guardar (no-op). Ajustado `tab-size: 4` en el editor.
- **FIX:** Se corrigió el botón "Cargar Nueva Materia" que no respondía cuando se comenzaba desde cero (sin materias registradas).


# Version 1.3.6 (2026-10-06)
- **FIX:** Linux: en algunas distribuciones actualizadas (como CachyOS, Arch o Fedora), la versión AppImage descargada desde GitHub no abría: se cerraba sola o quedaba la pantalla en blanco. Ya está corregido y ahora abre normalmente. 😀

# Version 1.3.5 (2026-09-24)
- **Nueva Funcionalidad:** Transcribir: agregamos dictado por voz con transcripción automática al final del apunte activo. El feature incluye soporte offline: los audios se cachean localmente por apunte y el procesamiento del texto se encola hasta recuperar la conexión a internet, asegurando la persistencia de datos sin depender de estar siempre online. Para activar esta funcionalidad tenes que cargar tu propia API KEY en configuraciones. Registrate y creala aca --> https://groq.com/
- **FIX:** Arrglamos el generador de PDF, podría darte problemas en el pasado pero ahora lo pulimos para que te proporcione mejores PDFs.
- **FIX:** En las tablas, se solía generar una letra negra en el nombre de las columnas, al generar PDFs, lo cual era ilegible. Ahora es blanco EstudIO para que te quede pipicucú la tabla de tu apunte.

# Version 1.2.4 (2026-09-08)
- **FIX:** Actualizada la validación al crear materias para admitir carreras de 1 a 6 años.
- **FIX:** Simplificación de etiquetas de fecha y hora en el formulario de recordatorios.

# Version 1.2.3 (2026-09-03)
- **Nueva Funcionalidad:** Horarios. Ahora podes crear y gestionar horarios de clases con la opción de compartirlos fácilmente. Podes especificar la materia, el día, la hora de inicio y fin, y el aula correspondiente. Los horarios se visualizan en una cuadrícula intuitiva y se pueden exportar/importar para compartirlos con compañeros.
- **Nueva Funcionalidad:** Sincronización con Google Drive. Podes activar la sincronización de tus apuntes con Google Drive para tener respaldo automático y acceder a tus notas desde cualquier computadora. Al sincronizar, se crea un archivo ZIP que puedes importar en otra instancia de EstudIO. Si pierdes todos tus datos, simplemente autentícate con tu cuenta de Gmail y recupera todo desde Google Drive.
- **Mejora:** Configuración rápida y sencilla de filas y columnas para crear tablas.
- **Mejora:** Cambio minimal al editar notas: las opciones de "materias", "recordatorio" y "horario" desaparecen para dar más espacio al editor de texto.

# Version 1.0.2 (2026-08-25)
- **Nueva Funcionalidad:** Atajo de teclado CTRL+S (también CMD+S en macOS) disponible mientras se edita un apunte para guardar el apunte al instante sin cerrar el editor.
- **Nueva Funcionalidad:** Verificación de actualizaciones al iniciar la aplicación, permitiendo instalar nuevas versiones lanzadas con un solo clic.
- **Fix:** Normalización de rutas de imágenes al exportar/importar notas en ZIP, convirtiendo rutas absolutas (`asset://`) a rutas relativas en la carpeta `.recursos`.

# Version 1.0.0 (2026-07-11)
- **Nueva Funcionalidad:** Primera versión oficial con editor TipTap Markdown, formato enriquecido y resaltado multicolor.
- **Nueva Funcionalidad:** Inserción y pegado directo de imágenes desde el portapapeles (CTRL+V).
- **Nueva Funcionalidad:** Gestión de materias (anuales y cuatrimestrales) con eliminación en cascada, agenda de recordatorios y mini-calendario mensual.
