#!/usr/bin/env bash
# Verifica se o XPI assinado é aceito pelo Firefox 162 sem depender do perfil ativo.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
XPI="${1:-$HOME/.config/mozilla/firefox/bfr2ekp3.default/extensions/geo-explorer@ptfarina.local.xpi}"
TMP_PROFILE="$(mktemp -d /tmp/opencode/geo-explorer/verify.XXXXXX)"
mkdir -p "${TMP_PROFILE}/extensions"
cp "$XPI" "${TMP_PROFILE}/extensions/geo-explorer@ptfarina.local.xpi"

TMPDIR=/tmp/opencode /opt/firefox/firefox --headless --no-remote \
  --profile "$TMP_PROFILE" about:blank >/dev/null 2>&1 &
FF_PID=$!
sleep 5
kill "$FF_PID" 2>/dev/null || true
wait "$FF_PID" 2>/dev/null || true

node -e '
const fs = require("fs");
const p = process.argv[1] + "/extensions.json";
const j = JSON.parse(fs.readFileSync(p, "utf8"));
const addon = j.addons.find(a => a.id === "geo-explorer@ptfarina.local");
if (!addon || !addon.active || addon.userDisabled) {
  console.error("XPI não foi ativado (assinatura inválida ou bloqueio).");
  process.exit(1);
}
console.log("OK:", addon.id, "active=", addon.active, "signedState/version=", addon.version);
' "$TMP_PROFILE"
