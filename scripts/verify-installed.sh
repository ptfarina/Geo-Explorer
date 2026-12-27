#!/usr/bin/env bash
# Verifica se o XPI assinado é aceito e ativado pelo Firefox 162 sem depender do perfil ativo.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
XPI="${1:-$HOME/.config/mozilla/firefox/bfr2ekp3.default/extensions/geo-explorer@ptfarina.local.xpi}"
TMP_PROFILE="$(mktemp -d /tmp/opencode/geo-explorer/verify.XXXXXX)"
mkdir -p "${TMP_PROFILE}/extensions"
cp "$XPI" "${TMP_PROFILE}/extensions/geo-explorer@ptfarina.local.xpi"
printf 'user_pref("extensions.autoDisableScopes", 0);\n' > "${TMP_PROFILE}/user.js"

TMPDIR=/tmp/opencode /opt/firefox/firefox --headless --no-remote \
  --profile "$TMP_PROFILE" about:blank >/dev/null 2>&1 &
FF_PID=$!
sleep 5
kill "$FF_PID" 2>/dev/null || true
wait "$FF_PID" 2>/dev/null || true

node -e '
const fs = require("fs");
const p = process.argv[1];
const j = JSON.parse(fs.readFileSync(p + "/extensions.json", "utf8"));
const a = j.addons.find(x => x.id === "geo-explorer@ptfarina.local");
if (!a || !a.active || a.userDisabled || a.signedState !== 2) {
  console.error("XPI não ativado:", a ? {active:a.active, userDisabled:a.userDisabled, signedState:a.signedState} : "ausente");
  process.exit(1);
}
const prefs = JSON.parse(fs.readFileSync(p + "/extension-preferences.json", "utf8"));
const granted = prefs["geo-explorer@ptfarina.local"] || {permissions:[], origins:[]};
console.log("OK:", a.id, "version=", a.version, "active=", a.active, "signedState=", a.signedState);
console.log("origins concedidas:", granted.origins.join(", ") || "(nenhuma)");
' "$TMP_PROFILE"
