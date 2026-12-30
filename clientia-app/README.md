# App Clientia (Flutter)

Flujo de entrada animado: splash, Log in y Sign up, en un solo archivo: [`lib/main.dart`](lib/main.dart).

## Cómo correrla

1. `flutter create clientia_app`
2. Reemplazá `clientia_app/lib/main.dart` con este `main.dart`.
3. `cd clientia_app && flutter run`

No necesita paquetes extra. Probado con Flutter 3.50 (compila sin errores en `flutter analyze` y en web).

## Cuenta demo

- Correo: `demo@clientiatech.com`
- Contraseña: `clientia2027`
- Código para recuperar contraseña: `246810`

Para conectarla a un login real, se crea una clase que implemente `AuthDelegate` y se pasa en `main()` en lugar de `DemoAuthDelegate`.

La letra pide `Inter`; si el teléfono no la tiene, usa la letra del sistema. Para Inter exacta, agregar el archivo de fuente en `pubspec.yaml`.

## Capturas

| Splash | Log in | Sign up |
|---|---|---|
| ![](capturas/1-splash.png) | ![](capturas/2-login.png) | ![](capturas/4-signup.png) |
