# Note2MD para Android

Aplicación de notas Markdown basada en HTML, CSS y JavaScript, empaquetada para Android con Capacitor 7.

## Funciones conservadas

- Crear, editar, buscar y eliminar notas.
- Editor visual, código Markdown, vista previa y panel de estadísticas.
- Insertar títulos, subtítulos, tareas, código, tablas, citas, fechas e índice.
- Importar y exportar archivos Markdown.
- Compartir notas, copiar contenido y dictado por voz cuando Android/WebView lo admita.
- Temas Midnight, Dracula, Sepia y Matrix.
- Temporizador Pomodoro, traductor en línea y navegación táctil.
- Guardado local automático en el almacenamiento web privado de la aplicación.
- Exportación e importación de un respaldo JSON completo de las notas.

## Requisitos para compilar en una PC

- Node.js 22 o superior.
- Java JDK 21.
- Android Studio y Android SDK (para compilar localmente).

## Preparar el proyecto

```bash
npm ci
npm run build
npx cap add android
npx cap sync android
npx cap open android
```

En Android Studio puedes ejecutar la app en un dispositivo o generar un APK desde **Build > Build Bundle(s) / APK(s) > Build APK(s)**.

Para compilar desde terminal:

```bash
cd android
./gradlew assembleDebug
```

El APK de depuración queda en:

`android/app/build/outputs/apk/debug/app-debug.apk`

## Compilación automática con GitHub Actions

1. Crea un repositorio en GitHub.
2. Sube todos los archivos de este proyecto, excepto `node_modules` y `www`.
3. Abre la pestaña **Actions** y habilita los workflows si GitHub lo solicita.
4. Ejecuta **Build Note2MD Android APK** con **Run workflow**, o realiza un `push` a `main`/`master`.
5. Al terminar, abre la ejecución y descarga el artefacto **Note2MD-Android-APK**.

El workflow genera un APK debug sin firma de publicación. Para publicar en Google Play se debe configurar una clave de firma privada y un flujo de release separado. No subas la clave ni contraseñas al repositorio.

## Respaldo de notas

En el menú lateral usa **Respaldo** para abrir el menú nativo de compartir/guardar el archivo JSON. Puedes guardarlo en Archivos, Drive u otro destino disponible. Para recuperar notas en este u otro teléfono, usa **Restaurar** y selecciona el archivo JSON. La restauración reemplaza las notas actuales, por lo que conviene exportar una copia antes.

Las notas se guardan localmente en el almacenamiento privado de la aplicación. Desinstalar la aplicación o borrar sus datos puede eliminar las notas locales; conserva respaldos fuera del teléfono.

## Dependencias

Capacitor, Capacitor Filesystem, Capacitor Share, Marked, Turndown y DOMPurify. La traducción y el dictado dependen de servicios/permisos externos y pueden requerir conexión o compatibilidad del dispositivo.
