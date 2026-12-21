#!/usr/bin/env bash
exec "$(dirname "$0")/install.sh" --groups all --no-services "$@"
