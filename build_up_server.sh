#!/bin/sh
set -eu

cd -- "$(dirname -- "$0")"
./build_server.sh
exec ./up_server.sh
