#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

LIB_DIR="$ROOT_DIR/java-bridge/lib"
BUILD_DIR="$ROOT_DIR/java-bridge/build"
SRC_DIR="$ROOT_DIR/java-bridge/src"
FREEJ2ME_JAR="$LIB_DIR/freej2me.jar"
ZIP_PATH="$LIB_DIR/freej2me_plus-v1.53.zip"
DOWNLOAD_URL="https://github.com/TASEmulators/freej2me-plus/releases/download/1.53/freej2me_plus-v1.53.zip"

mkdir -p "$LIB_DIR" "$BUILD_DIR" "$ROOT_DIR/data/jars" "$ROOT_DIR/data/sessions"

if [ ! -f "$FREEJ2ME_JAR" ]; then
  echo "[setup] Downloading FreeJ2ME-Plus v1.53..."
  curl -fSL "$DOWNLOAD_URL" -o "$ZIP_PATH"

  echo "[setup] Inspecting archive entries..."
  TMP_EXTRACT="$(mktemp -d)"
  unzip -q "$ZIP_PATH" -d "$TMP_EXTRACT"
  CHOSEN="$(find "$TMP_EXTRACT" -type f -iname '*freej2me*.jar' ! -iname '*-lr.jar' ! -iname '*-sdl.jar' | head -n 1 || true)"
  if [ -z "$CHOSEN" ]; then
    CHOSEN="$(find "$TMP_EXTRACT" -type f -iname '*.jar' ! -iname '*-lr.jar' ! -iname '*-sdl.jar' | head -n 1 || true)"
  fi
  if [ -z "$CHOSEN" ]; then
    rm -rf "$TMP_EXTRACT"
    echo "No suitable freej2me jar found inside $ZIP_PATH" >&2
    exit 1
  fi
  echo "[setup] Extracting $CHOSEN -> $FREEJ2ME_JAR"
  cp "$CHOSEN" "$FREEJ2ME_JAR"
  rm -rf "$TMP_EXTRACT" "$ZIP_PATH"
else
  echo "[setup] Using existing $FREEJ2ME_JAR"
fi

echo "[setup] Compiling java-bridge sources..."
rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR"
mapfile -t JAVA_FILES < <(find "$SRC_DIR" -type f -name '*.java' | sort)
if [ "${#JAVA_FILES[@]}" -eq 0 ]; then
  echo "No .java files found in $SRC_DIR" >&2
  exit 1
fi
javac -encoding UTF-8 -cp "$FREEJ2ME_JAR" -d "$BUILD_DIR" "${JAVA_FILES[@]}"
echo "[setup] Compiled ${#JAVA_FILES[@]} Java files into $BUILD_DIR"

echo "[setup] Installing Node.js dependencies..."
npm install

echo "[setup] Done! Run 'npm start' to launch J2ME Cloud Runner."
