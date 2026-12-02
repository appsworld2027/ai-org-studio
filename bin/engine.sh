#!/usr/bin/env bash
# Legacy subscription-backed Claude/Codex launchers are retired for AppsWorld AI Org.
# The only remaining adapter coverage is the isolated Playwright harness using e2e/fake/*.
printf '%s\n' "Legacy Claude/Codex engines are disabled. Use the canonical free-only AI Org worker." >&2
exit 64
