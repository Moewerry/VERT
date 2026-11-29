#!/bin/sh
set -eu

cd -- "$(dirname -- "$0")"

# Use Docker's bundled BuildKit instead of bootstrapping a builder image from Docker Hub.
export DOCKER_BUILDKIT=1
export COMPOSE_BAKE=false
exec docker compose -f docker-compose.yml build --builder default vert
