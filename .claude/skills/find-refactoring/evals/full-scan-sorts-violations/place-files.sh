#!/usr/bin/env bash
set -eu
HERE="$(cd "$(dirname "$0")" && pwd)"
WITH_SKILL="${WITH_SKILL:-1}" bash "$HERE/../files/shop-app/setup.sh" "$HERE"
