# App MDM Ubicaciones — paquete para compartir

## Contenido

- `android/app/build/outputs/apk/debug/app-debug.apk`: APK de prueba listo para instalar.
- `src/`: código fuente Ionic/Angular de la app.
- `android/`: proyecto Android de Capacitor.
- `backend/android_ubicacion_reportes.php`: endpoint necesario para enviar reportes.

## Instalación rápida

1. Copiar el APK al teléfono Android.
2. Abrirlo e instalarlo; si Android lo solicita, permitir instalación desde esa fuente.
3. Iniciar sesión con un usuario autorizado para la app de Ubicaciones.

## Reportes y contactos

En **Mi ruta** aparecen los contactos de soporte y el botón **Reportar problema**. Los seis teléfonos incluidos son ficticios para la propuesta y deben reemplazarse por los oficiales antes de publicar.

## Despliegue del backend

Copiar `backend/android_ubicacion_reportes.php` al directorio `public/api/` del servidor MDM. La APK usa como API:

`https://mfd.antlia.mx/api`

El endpoint debe estar desplegado en el servidor para que el envío de reportes funcione.

## Compilación desde código

```powershell
npm install
npx ng build --configuration production
npx cap sync android
Push-Location android
.\gradlew.bat assembleDebug
Pop-Location
```
