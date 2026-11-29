// One command to build the TrussLab Android app.
//   npm run android:debug     → debug APK with Google's TEST ads (safe to tap)   android/app/build/outputs/apk/debug/
//   npm run android:release   → signed release APK + AAB with LIVE ads            release/
// Settings come from .env.android (copy .env.android.example) or the environment:
//   API_URL, SITE_URL, PRIVACY_URL, CONTACT_EMAIL, ADMOB_* (optional overrides). JAVA_HOME / ANDROID_HOME if not auto-detected.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mode = process.argv[2] === 'release' ? 'release' : 'debug';
const envFile = path.join(root, '.env.android');
const env = { ...process.env };
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith('#') && env[m[1]] === undefined) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
env.APP = 'android';
env.ADMOB_TESTING = mode === 'debug' ? '1' : (env.ADMOB_TESTING || '0');

// toolchain auto-detection (Windows defaults); override with JAVA_HOME / ANDROID_HOME
const first = (...c) => c.find((p) => p && fs.existsSync(p));
env.JAVA_HOME = first(env.JAVA_HOME, 'C:/Program Files/Java/jdk-21', 'C:/Program Files/Android/Android Studio/jbr', 'C:/Program Files/Java/jdk-17.0.2') || env.JAVA_HOME;
const sdk = first(env.ANDROID_HOME, env.ANDROID_SDK_ROOT, env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Android/Sdk'), path.join(process.env.HOME || '', 'Library/Android/sdk'), path.join(process.env.HOME || '', 'Android/Sdk'));
const localProps = path.join(root, 'android/local.properties');
if (sdk && !fs.existsSync(localProps)) fs.writeFileSync(localProps, `sdk.dir=${sdk.replace(/\\/g, '/')}\n`);

if (mode === 'release') {
  const missing = ['API_URL', 'SITE_URL'].filter((k) => !env[k]);
  if (missing.length) { console.error(`Set ${missing.join(' and ')} in .env.android (see .env.android.example).`); process.exit(1); }
  if (!fs.existsSync(path.join(root, 'android/keystore.properties'))) { console.error('android/keystore.properties is missing: see docs/ANDROID.md → "Signing".'); process.exit(1); }
}

const run = (cmd, args, cwd) => {
  console.log(`\n> ${cmd} ${args.join(' ')}`);
  const r = spawnSync(cmd, args, { cwd: cwd || root, env, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) process.exit(r.status || 1);
};
run('node', ['frontend/build.mjs']);
run('npx', ['cap', 'sync', 'android']);
const gradlew = process.platform === 'win32' ? `"${path.join(root, 'android', 'gradlew.bat')}"` : './gradlew';
const tasks = mode === 'release' ? ['assembleRelease', 'bundleRelease'] : ['assembleDebug'];
run(gradlew, [...tasks, '--no-daemon'], path.join(root, 'android'));

if (mode === 'release') {
  const props = fs.readFileSync(path.join(root, 'android/gradle.properties'), 'utf8');
  const ver = (props.match(/TRUSSLAB_VERSION_NAME=(.*)/) || [])[1] || '1.0.0', code = (props.match(/TRUSSLAB_VERSION_CODE=(.*)/) || [])[1] || '1';
  const outDir = path.join(root, 'release');
  fs.mkdirSync(outDir, { recursive: true });
  const apk = path.join(root, 'android/app/build/outputs/apk/release/app-release.apk');
  const aab = path.join(root, 'android/app/build/outputs/bundle/release/app-release.aab');
  fs.copyFileSync(apk, path.join(outDir, `TrussLab-${ver}-${code}.apk`));
  fs.copyFileSync(aab, path.join(outDir, `TrussLab-${ver}-${code}.aab`));
  console.log(`\n✓ release/TrussLab-${ver}-${code}.aab  (upload this to Google Play)\n✓ release/TrussLab-${ver}-${code}.apk  (for direct install / testing)`);
} else {
  console.log('\n✓ android/app/build/outputs/apk/debug/app-debug.apk  (test ads)');
}
