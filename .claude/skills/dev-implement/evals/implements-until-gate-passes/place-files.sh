#!/usr/bin/env bash
set -eu
HERE="$(cd "$(dirname "$0")" && pwd)"
bash "$HERE/../files/cart-app/setup.sh" "$HERE"
