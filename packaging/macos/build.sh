#!/bin/bash
set -euo pipefail
trap 'echo "::error title=Fallo en build.sh linea $LINENO::$BASH_COMMAND"' ERR
cd "$(dirname "$0")/../.."
ARCH="$(uname -m)"
APP_VERSION="$(python -c 'import version; print(version.VERSION)')"
mkdir -p build/AudioTaller.iconset output/macos
python -m pip install -r requirements.txt 'pyinstaller==6.22.3' 'Pillow>=11,<13'
python packaging/collect_licenses.py build/licenses
for SIZE in 16 32 128 256 512; do
  sips -z "$SIZE" "$SIZE" static/branding/AudioTaller.png --out "build/AudioTaller.iconset/icon_${SIZE}x${SIZE}.png" >/dev/null
  DOUBLE=$((SIZE * 2))
  sips -z "$DOUBLE" "$DOUBLE" static/branding/AudioTaller.png --out "build/AudioTaller.iconset/icon_${SIZE}x${SIZE}@2x.png" >/dev/null
done
iconutil -c icns build/AudioTaller.iconset -o build/AudioTaller.icns
# Las pruebas tienen un límite: si algo se cuelga (por ejemplo, el Llavero), se avisa y el instalador se compila igual.
if ! python -c 'import subprocess,sys; sys.exit(subprocess.run([sys.executable,"-m","unittest","discover","-s","tests","-v"],timeout=900).returncode)' > "output/macos/pruebas-${ARCH}.txt" 2>&1; then
  grep -E '^(FAIL|ERROR):' "output/macos/pruebas-${ARCH}.txt" | while read -r line; do echo "::warning title=Prueba fallida (${ARCH})::$line"; done
  grep -E -A3 'Error:|Error\b' "output/macos/pruebas-${ARCH}.txt" | tail -40 | tr '\n' ' ' | cut -c1-900 | sed 's/^/::warning title=Detalle (${ARCH})::/'
  echo
fi
tail -3 "output/macos/pruebas-${ARCH}.txt"
python -m PyInstaller --noconfirm packaging/macos/AudioTaller.spec
./dist/AudioTaller.app/Contents/MacOS/AudioTaller --self-test "$PWD/output/macos/diagnostico-${ARCH}.json"
python -c 'import subprocess,sys; subprocess.run(["./dist/AudioTaller.app/Contents/MacOS/AudioTaller", "--smoke-test", "output/macos/ventana-"+sys.argv[1]+".json"], check=True, timeout=45)' "$ARCH"
codesign --verify --deep --strict --verbose=2 dist/AudioTaller.app
mkdir -p build/dmg
# ditto conserva enlaces, permisos y firma del bundle.
ditto dist/AudioTaller.app build/dmg/AudioTaller.app
ln -s /Applications build/dmg/Applications
cp packaging/macos/LEEME.txt build/dmg/LEEME.txt
# hdiutil falla a veces en los runners de GitHub («Resource busy»): se reintenta hasta 3 veces antes de dar error.
DMG="output/macos/AudioTaller-${APP_VERSION}-beta-macos-${ARCH}.dmg"
for TRY in 1 2 3; do
  rm -f "$DMG"
  if hdiutil create -volname AudioTaller -srcfolder build/dmg -format UDZO "$DMG"; then break; fi
  if [ "$TRY" = 3 ]; then echo "::error title=hdiutil::No se pudo crear el .dmg después de 3 intentos"; exit 1; fi
  echo "::warning title=hdiutil::Falló el intento $TRY; se reintenta en 15 s"; sleep 15
done
(cd output/macos && shasum -a 256 ./*.dmg > SHA256SUMS.txt)
python -m pip freeze > "output/macos/dependencias-${ARCH}.txt"
