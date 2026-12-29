#!/bin/bash
# sign_apk.sh IN OUT: signs an APK with the release key. INGUN_SIGNING_KEY holds
# the key (PKCS#8, base64); its certificate is public and lives in the repository.
# Without the certificate of this key, it prints one to commit, and stops. It never prints the key.
set -euo pipefail
cd "$(dirname "$0")/.."
fail() { echo "::error::$1"; exit 1; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
CERT=signing/cert.pem
printf %s "$INGUN_SIGNING_KEY" | tr -d '[:space:]' | base64 -d > "$T/key.pk8" 2>/dev/null ||
  fail "INGUN_SIGNING_KEY is not base64."
openssl pkcs8 -nocrypt -inform DER -in "$T/key.pk8" -out "$T/key.pem" 2>/dev/null ||
  fail "INGUN_SIGNING_KEY is not a private key in PKCS#8 form."
openssl pkey -in "$T/key.pem" -pubout -out "$T/key.pub"
if ! openssl x509 -in $CERT -noout -pubkey 2>/dev/null | cmp -s - "$T/key.pub"; then
  openssl req -x509 -new -sha256 -key "$T/key.pem" -subj "/CN=IngUn Photos" -days 10950 -out "$T/cert.pem"
  echo "This certificate is public. Before the first release, commit it as android/$CERT:"
  cat "$T/cert.pem"
  fail "INGUN_SIGNING_KEY does not belong to android/$CERT. After the first release, put the old key back instead: phones refuse updates signed with another one."
fi
BT=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
"$BT/zipalign" -f -P 16 4 "$1" "$T/aligned.apk"
"$BT/apksigner" sign --key "$T/key.pk8" --cert $CERT --out "$2" "$T/aligned.apk"
rm -f "$2.idsig"
"$BT/apksigner" verify --min-sdk-version 26 --print-certs "$2" | grep "SHA-256"
