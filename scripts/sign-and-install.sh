#!/usr/bin/env bash
# Assinatura AMO (unlisted) + instalação permanente no Firefox 162 Release.
# Execute no SEU terminal: as credenciais são lidas com eco desligado, ficam
# apenas na memória deste processo e nunca são gravadas em disco nem enviadas
# a este canal de conversa.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SIGNED_DIR="/tmp/opencode/geo-explorer/signed"
PROFILES_INI="${HOME}/.config/mozilla/firefox/profiles.ini"

cleanup() { unset AMO_JWT_ISSUER AMO_JWT_SECRET; }
trap cleanup EXIT

if [[ -z "${AMO_JWT_ISSUER:-}" || -z "${AMO_JWT_SECRET:-}" ]]; then
  if [[ ! -t 0 ]]; then
    echo "Execute este script em um terminal interativo para digitar as chaves com segurança." >&2
    exit 1
  fi
  read -r -p "AMO JWT issuer (API key): " AMO_JWT_ISSUER
  read -s -r -p "AMO JWT secret (API secret): " AMO_JWT_SECRET
  printf '\n'
fi

if [[ -z "${AMO_JWT_ISSUER:-}" || -z "${AMO_JWT_SECRET:-}" ]]; then
  echo "Credenciais vazias; abortando." >&2
  exit 1
fi

# Perfil padrão do Firefox (Default=1 em profiles.ini)
PROFILE_PATH="$(awk -F= '/^\[Profile/{p=1} p && /^Default=1/{d=1} p && /^Path=/{path=$2} p && /^$/{if(d) print path; p=0; d=0} END{if(d) print path}' "$PROFILES_INI" | head -1)"
if [[ -z "$PROFILE_PATH" ]]; then
  echo "Não foi possível localizar o perfil padrão em $PROFILES_INI" >&2
  exit 1
fi
PROFILE="${HOME}/.config/mozilla/firefox/${PROFILE_PATH}"
mkdir -p "$SIGNED_DIR" "${PROFILE}/extensions"

cd "$ROOT"
npm run build

npx web-ext sign \
  --source-dir dist \
  --channel unlisted \
  --api-key "$AMO_JWT_ISSUER" \
  --api-secret "$AMO_JWT_SECRET" \
  --artifacts-dir "$SIGNED_DIR"

SIGNED_XPI="$(ls -t "${SIGNED_DIR}"/*.xpi | head -1)"
cp "$SIGNED_XPI" "${PROFILE}/extensions/geo-explorer@ptfarina.local.xpi"

# XPI assinado instalado por sideload vem desabilitado por padrão
# (extensions.autoDisableScopes=9). Libera o escopo app-profile.
touch "${PROFILE}/user.js"
if ! grep -q '^user_pref("extensions.autoDisableScopes"' "${PROFILE}/user.js"; then
  printf 'user_pref("extensions.autoDisableScopes", 0);\n' >> "${PROFILE}/user.js"
fi

echo "Assinado e instalado em ${PROFILE}/extensions/geo-explorer@ptfarina.local.xpi"
echo "Reinicie o Firefox e confirme em about:addons."
