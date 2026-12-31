#!/bin/sh
set -eu
# Network failures and missing branches must still fail validation.
tip=$(git ls-remote --exit-code origin refs/heads/main)
if [ "${tip%%[[:space:]]*}" = "${GITHUB_SHA:?}" ]; then
    echo current=true >> "$GITHUB_OUTPUT"
else
    echo "::notice::A newer main revision superseded this release. Skipping publication."
    echo current=false >> "$GITHUB_OUTPUT"
fi
