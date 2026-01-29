# expo-android-signing

Expo config plugin that configures Android release signing: copies your keystore into the Android app, adds signing variables to `gradle.properties`, and patches `android/app/build.gradle` so release builds use your signing config.

## Installation

```bash
npm install expo-android-signing
# or
yarn add expo-android-signing
# or
pnpm add expo-android-signing
```

## Usage

1. Add the plugin to `app.config.js` (or `app.json`):

```js
module.exports = ({ config }) => ({
  ...config,
  expo: {
    ...config.expo,
    plugins: [
      // ...other plugins
      [
        "expo-android-signing",
        {
          keystoreSourcePath: "./android-signing/your-app.keystore",
          keystoreFileName: "your-app.keystore",
          storePassword: "your-store-password",
          keyPassword: "your-key-password",
          keyAlias: "your-key-alias"
        }
      ]
    ]
  }
});
```

2. Ensure your keystore file exists at the path given by `keystoreSourcePath` (relative to the project root).

3. Run a release build:

```bash
npx expo prebuild
cd android && ./gradlew assembleRelease
```

Or with EAS:

```bash
eas build --platform android --profile production
```

## Options

| Option               | Type   | Description                                              |
|----------------------|--------|----------------------------------------------------------|
| `keystoreSourcePath` | string | Path to keystore file (relative to project root)         |
| `keystoreFileName`   | string | Filename for the keystore in `android/app/`              |
| `storePassword`      | string | Keystore password                                        |
| `keyPassword`        | string | Key password                                             |
| `keyAlias`           | string | Key alias (e.g. `my-app-release`)                        |

## What it does

1. **Copy keystore** – Copies the keystore from `keystoreSourcePath` to `android/app/<keystoreFileName>`.
2. **gradle.properties** – Adds `MYAPP_UPLOAD_STORE_FILE`, `MYAPP_UPLOAD_KEY_ALIAS`, `MYAPP_UPLOAD_STORE_PASSWORD`, `MYAPP_UPLOAD_KEY_PASSWORD`.
3. **build.gradle** – Ensures a `release` block exists in `signingConfigs` and that the release build type uses `signingConfigs.release`.

## Requirements

- **expo** >= 49
- **Node** >= 18

## Security

Do not commit keystore files or real passwords. Use environment variables or a secrets manager and reference them in `app.config.js` (e.g. `process.env.ANDROID_STORE_PASSWORD`).

## License

MIT
