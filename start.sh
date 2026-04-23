#!/usr/bin/env bash
set -e

cd "$(dirname "$0")"

# First-time setup: install deps + rebuild native modules
if [ ! -d node_modules ]; then
  echo "📦 Installing dependencies..."
  npm install --ignore-scripts
  echo "⚙️  Building native modules for Electron..."
  node node_modules/electron/install.js
  npx electron-rebuild -f -w better-sqlite3,sharp
fi

echo "🚀 Starting Photo Manager..."
env -u ELECTRON_RUN_AS_NODE npx electron-vite dev
