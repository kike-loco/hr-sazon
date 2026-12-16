#!/usr/bin/env bash
# Pull the registry images Compose needs. Dockerfiles still build web/agent/wa/api/auth/acl-init.
# Dgraph is image-only: nothing is vendored as a tarball.
set -euo pipefail

IMAGES=(
  dgraph/dgraph:v24.1.0
  node:22-bookworm-slim
  python:3.12-slim
)

for image in "${IMAGES[@]}"; do
  echo "pull ${image}"
  docker pull "${image}"
done

echo "ok: pinned Dgraph and shared base images"
