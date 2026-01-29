const {
  withAppBuildGradle,
  withGradleProperties,
  withDangerousMod,
} = require("expo/config-plugins");
const fs = require("fs");
const path = require("path");

/**
 * Expo config plugin: configures Android release signing.
 *
 * @param {object} config - Expo config
 * @param {object} props - Plugin options
 * @param {string} props.keystoreSourcePath - Path to keystore (relative to project root)
 * @param {string} props.keystoreFileName - Keystore filename (e.g. my-app.keystore)
 * @param {string} props.storePassword - Keystore password
 * @param {string} props.keyPassword - Key password
 * @param {string} props.keyAlias - Key alias
 * @returns {object} Modified config
 */
module.exports = function withAndroidSigning(config, props) {
  const {
    keystoreSourcePath,
    keystoreFileName,
    storePassword,
    keyPassword,
    keyAlias,
  } = props || {};

  const required = { keystoreSourcePath, keystoreFileName, storePassword, keyPassword, keyAlias };
  const missing = Object.entries(required).filter(([, v]) => v == null || v === "").map(([k]) => k);
  if (missing.length) {
    throw new Error(`expo-android-signing: missing required options: ${missing.join(", ")}`);
  }

  /** 1️⃣ Copy keystore to android/app/ */
  config = withDangerousMod(config, [
    "android",
    async (config) => {
      const androidAppPath = path.join(
        config.modRequest.platformProjectRoot,
        "app"
      );

      const source = path.resolve(
        config.modRequest.projectRoot,
        keystoreSourcePath
      );

      const destination = path.join(androidAppPath, keystoreFileName);

      if (!fs.existsSync(source)) {
        throw new Error(`expo-android-signing: keystore not found at ${source}`);
      }
      fs.copyFileSync(source, destination);
      console.log("✔ Copied keystore →", destination);

      return config;
    },
  ]);

  /** 2️⃣ Add variables to gradle.properties */
  config = withGradleProperties(config, (config) => {
    config.modResults.push(
      {
        type: "property",
        key: "MYAPP_UPLOAD_STORE_FILE",
        value: keystoreFileName,
      },
      {
        type: "property",
        key: "MYAPP_UPLOAD_KEY_ALIAS",
        value: keyAlias,
      },
      {
        type: "property",
        key: "MYAPP_UPLOAD_STORE_PASSWORD",
        value: storePassword,
      },
      {
        type: "property",
        key: "MYAPP_UPLOAD_KEY_PASSWORD",
        value: keyPassword,
      }
    );
    return config;
  });

  /** 3️⃣ Patch android/app/build.gradle cleanly */
  config = withAppBuildGradle(config, (config) => {
    let gradle = config.modResults.contents;

    // 1. Check if signingConfigs exists
    if (!gradle.includes("signingConfigs {")) {
      console.warn("⚠ signingConfigs block not found in build.gradle.");
      return config;
    }

    // 2. Insert release signing config cleanly
    const signingConfigsMatch = gradle.match(/signingConfigs\s*\{/);
    if (signingConfigsMatch) {
      const startPos = signingConfigsMatch.index;
      let braceCount = 0;
      let endPos = startPos;

      for (let i = startPos; i < gradle.length; i++) {
        if (gradle[i] === '{') braceCount++;
        if (gradle[i] === '}') {
          braceCount--;
          if (braceCount === 0) {
            endPos = i;
            break;
          }
        }
      }

      if (endPos > startPos) {
        const beforeBlock = gradle.substring(0, startPos);
        const innerContent = gradle.substring(startPos + signingConfigsMatch[0].length, endPos);
        const afterBlock = gradle.substring(endPos + 1);

        const releaseExists = innerContent.includes("release {");
        let fixedInner = innerContent;

        // Fix debug block if it exists
        if (fixedInner.includes("debug {")) {
          const debugMatch = fixedInner.match(/debug\s*\{/);
          if (debugMatch) {
            const debugStart = debugMatch.index;
            let debugBraceCount = 0;
            let debugEnd = -1;

            for (let i = debugStart; i < fixedInner.length; i++) {
              if (fixedInner[i] === '{') debugBraceCount++;
              if (fixedInner[i] === '}') {
                debugBraceCount--;
                if (debugBraceCount === 0) {
                  debugEnd = i;
                  break;
                }
              }
            }

            if (debugEnd === -1 || debugBraceCount > 0) {
              const releaseStart = fixedInner.indexOf("release {");
              const insertPoint = releaseStart > 0 ? releaseStart : fixedInner.length;

              const debugContent = fixedInner.substring(debugStart + debugMatch[0].length, insertPoint).trim();
              const beforeDebug = fixedInner.substring(0, debugStart).trim();
              const afterInsert = releaseStart > 0 ? fixedInner.substring(insertPoint) : '';

              fixedInner = (beforeDebug ? beforeDebug + '\n        ' : '        ') +
                'debug {\n' +
                debugContent.split('\n')
                  .filter(line => line.trim())
                  .map(line => '            ' + line.trim())
                  .join('\n') +
                '\n        }' +
                (releaseStart > 0 ? '\n\n        ' : '') +
                afterInsert;
            } else {
              const debugBlockContent = fixedInner.substring(debugStart + debugMatch[0].length, debugEnd).trim();
              const beforeDebug = fixedInner.substring(0, debugStart).trim();
              const afterDebug = fixedInner.substring(debugEnd + 1);

              fixedInner = (beforeDebug ? beforeDebug + '\n        ' : '        ') +
                'debug {\n' +
                debugBlockContent.split('\n')
                  .filter(line => line.trim())
                  .map(line => '            ' + line.trim())
                  .join('\n') +
                '\n        }' +
                afterDebug;
            }
          }
        }

        // Fix release block indentation if it exists
        if (releaseExists) {
          const releaseMatch = fixedInner.match(/release\s*\{/);
          if (releaseMatch) {
            const releaseStart = releaseMatch.index;
            let releaseBraceCount = 0;
            let releaseEnd = -1;

            for (let i = releaseStart; i < fixedInner.length; i++) {
              if (fixedInner[i] === '{') releaseBraceCount++;
              if (fixedInner[i] === '}') {
                releaseBraceCount--;
                if (releaseBraceCount === 0) {
                  releaseEnd = i;
                  break;
                }
              }
            }

            if (releaseEnd > releaseStart) {
              const releaseContent = fixedInner.substring(releaseStart + releaseMatch[0].length, releaseEnd).trim();
              const beforeRelease = fixedInner.substring(0, releaseStart).trim();
              const afterRelease = fixedInner.substring(releaseEnd + 1);

              const normalizedRelease = '        release {\n' +
                releaseContent.split('\n')
                  .filter(line => line.trim())
                  .map(line => '            ' + line.trim())
                  .join('\n') +
                '\n        }';

              fixedInner = (beforeRelease ? beforeRelease + '\n\n        ' : '        ') + normalizedRelease + afterRelease;
            }
            gradle = beforeBlock + 'signingConfigs {\n' + fixedInner + '\n    }' + afterBlock;
          } else {
            // Add release block
            const releaseBlock = '        release {\n' +
              '            storeFile file(MYAPP_UPLOAD_STORE_FILE)\n' +
              '            storePassword MYAPP_UPLOAD_STORE_PASSWORD\n' +
              '            keyAlias MYAPP_UPLOAD_KEY_ALIAS\n' +
              '            keyPassword MYAPP_UPLOAD_KEY_PASSWORD\n' +
              '        }';

            const separator = fixedInner.trim() ? '\n\n' : '\n';
            gradle = beforeBlock + 'signingConfigs {\n' + fixedInner + separator + releaseBlock + '\n    }' + afterBlock;
          }
        } else {
          // No release block yet – add it
          const releaseBlock = '        release {\n' +
            '            storeFile file(MYAPP_UPLOAD_STORE_FILE)\n' +
            '            storePassword MYAPP_UPLOAD_STORE_PASSWORD\n' +
            '            keyAlias MYAPP_UPLOAD_KEY_ALIAS\n' +
            '            keyPassword MYAPP_UPLOAD_KEY_PASSWORD\n' +
            '        }';

          const separator = fixedInner.trim() ? '\n\n' : '\n';
          gradle = beforeBlock + 'signingConfigs {\n' + fixedInner + separator + releaseBlock + '\n    }' + afterBlock;
        }
      }
    }

    // 3. Update release build type to use signingConfigs.release
    gradle = gradle.replace(
      /signingConfig signingConfigs\.debug/g,
      "signingConfig signingConfigs.release"
    );

    config.modResults.contents = gradle;
    return config;
  });

  return config;
};
