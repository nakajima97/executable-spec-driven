#!/usr/bin/env bash
set -eu
HERE="$(cd "$(dirname "$0")" && pwd)"
bash "$HERE/../files/order-app/setup.sh" "$HERE"
