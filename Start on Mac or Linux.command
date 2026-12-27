#!/bin/sh
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed yet. Get it from https://nodejs.org then open this file again."; exit 1
fi
if [ ! -d node_modules ]; then
  echo "First start: fetching the app's parts. This can take a few minutes."
  npm ci || { echo "Something went wrong. Copy the text above and send it to Claude."; exit 1; }
fi
npm start -- "$@" || echo "Something went wrong. Copy the text above and send it to Claude."
