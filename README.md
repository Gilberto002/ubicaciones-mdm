# App MDM

Aplicación independiente Ionic/Angular para registrar y administrar levantamientos de ubicaciones. Toma como referencia técnica la app de Colaboradores, pero mantiene paquete, sesión, dependencias y plataformas nativas propias.

## Configuración requerida

La app está configurada para consumir el API comercial de MDM en:

`https://mfd.antlia.mx/api`

La URL se define en:

- `src/environments/environment.ts`
- `src/environments/environment.prod.ts`

El servidor del cliente debe exponer estos endpoints bajo esa URL:

- `android_tecnico_login.php`
- `android_ubicaciones_listar.php`
- `android_ubicacion_detalle.php`
- `android_ubicacion_guardar.php`
- `android_ubicacion_estatus.php`
- `android_ubicacion_foto_eliminar.php`
- `android_ubicacion_sugerida.php`

Todos, salvo el login, reciben `Authorization: Bearer TECH_...`. La app no apunta al servidor de gobierno para evitar mezclar segmentos.

## Desarrollo

```bash
npm install
npm start
```

## Android e iOS

```bash
npm run build:prod
npx cap sync
npx cap open android
npx cap open ios
```

El proyecto nativo de iOS se genera en Windows, pero requiere macOS, Xcode y CocoaPods para compilar y firmar.

## Funcionalidad incluida

- Login técnico con sesión de 12 horas.
- Tablero y conteos por estado.
- Búsqueda, filtro y actualización al deslizar.
- Alta y edición en seis pasos.
- Captura GPS y apertura de Google Maps.
- Acceso, electricidad, conectividad y contacto responsable.
- Evidencias por siete categorías, con validación de formato, peso y cantidad.
- Detalle completo y cambio de estado.
- Borrador local para continuar sin conexión.
- Diseño adaptable a teléfono, tableta y escritorio.
