#!/bin/sh
# Fix ownership of mounted volumes that Docker always creates as root:root
# before dropping privileges to the non-root app user. Needed because
# /data/backups is a separate named-volume mount nested inside the /data
# bind mount, so the image's build-time `chown -R /app /data` (which only
# covers the bind-mounted /data itself) never applies to it, and a fresh
# named volume is always owned root:root 755 regardless of what the image
# sets up at build time.
set -e

if [ -d /data/backups ]; then
    chown -R appuser:appuser /data/backups
fi

exec su-exec appuser "$@"
