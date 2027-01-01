//! This device's CloudShare identity: a key and a certificate that it signed itself, made on first use. Others know the
//! device by the hash of the certificate. It is built the same way as in IngUn Explorer, so that both apps recognize
//! each other.

use ring::{
    rand::SystemRandom,
    signature::{self, EcdsaKeyPair, KeyPair},
};
use serde::{Deserialize, Serialize};
use std::path::Path;

pub struct Identity {
    pub cert: Vec<u8>,
    /// PKCS#8.
    pub key: Vec<u8>,
    pub fingerprint: String,
}

#[derive(Serialize, Deserialize)]
struct Stored {
    cert: String,
    key: String,
}

impl Identity {
    pub fn load(path: &Path) -> Identity {
        let stored: Option<Stored> = std::fs::read(path).ok().and_then(|d| serde_json::from_slice(&d).ok());
        if let Some(s) = stored
            && let (Some(cert), Some(key)) = (unhex(&s.cert), unhex(&s.key))
            && EcdsaKeyPair::from_pkcs8(&signature::ECDSA_P256_SHA256_ASN1_SIGNING, &key, &SystemRandom::new()).is_ok()
        {
            return Identity::from(cert, key);
        }
        // First use, or a damaged file.
        let made = Identity::create();
        let text = serde_json::to_vec(&Stored { cert: hex(&made.cert), key: hex(&made.key) }).unwrap_or_default();
        if crate::files::write(path, &text).is_ok() {
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600));
            }
        }
        made
    }

    fn from(cert: Vec<u8>, key: Vec<u8>) -> Identity {
        let fingerprint = sha256_hex(&cert);
        Identity { cert, key, fingerprint }
    }

    pub fn create() -> Identity {
        let rng = SystemRandom::new();
        let alg = &signature::ECDSA_P256_SHA256_ASN1_SIGNING;
        let key = EcdsaKeyPair::generate_pkcs8(alg, &rng).expect("a new key").as_ref().to_vec();
        let pair = EcdsaKeyPair::from_pkcs8(alg, &key, &rng).expect("the new key");
        let public = pair.public_key().as_ref().to_vec();

        let curve = seq(&[oid(&[0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x02, 0x01]), oid(&[0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x03, 0x01, 0x07])]);
        let signed_with = seq(&[oid(&[0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x04, 0x03, 0x02])]); // ECDSA with SHA-256
        let name = seq(&[tlv(0x31, &seq(&[oid(&[0x55, 0x04, 0x03]), tlv(0x0C, b"IngUn CloudShare")]))]);
        let mut serial = [0u8; 16];
        getrandom::fill(&mut serial).expect("a random number");
        serial[0] = 1 + serial[0] % 126;
        let body = seq(&[
            tlv(0xA0, &tlv(0x02, &[2])), // version 3
            tlv(0x02, &serial),
            signed_with.clone(),
            name.clone(),
            seq(&[tlv(0x17, b"200101000000Z"), tlv(0x18, b"99991231235959Z")]),
            name,
            seq(&[curve, tlv(0x03, &[&[0], public.as_slice()].concat())]),
        ]);
        let sig = pair.sign(&rng, &body).expect("a signature");
        let cert = seq(&[body, signed_with, tlv(0x03, &[&[0], sig.as_ref()].concat())]);
        Identity::from(cert, key)
    }
}

fn tlv(tag: u8, v: &[u8]) -> Vec<u8> {
    let n = v.len();
    let mut out = vec![tag];
    match n {
        0..128 => out.push(n as u8),
        128..256 => out.extend([0x81, n as u8]),
        _ => out.extend([0x82, (n >> 8) as u8, n as u8]),
    }
    out.extend_from_slice(v);
    out
}

fn seq(parts: &[Vec<u8>]) -> Vec<u8> {
    tlv(0x30, &parts.concat())
}

fn oid(v: &[u8]) -> Vec<u8> {
    tlv(0x06, v)
}

pub fn sha256_hex(data: &[u8]) -> String {
    hex(ring::digest::digest(&ring::digest::SHA256, data).as_ref())
}

pub fn hex(data: &[u8]) -> String {
    data.iter().map(|b| format!("{b:02x}")).collect()
}

fn unhex(s: &str) -> Option<Vec<u8>> {
    if !s.len().is_multiple_of(2) {
        return None;
    }
    (0..s.len()).step_by(2).map(|i| u8::from_str_radix(s.get(i..i + 2)?, 16).ok()).collect()
}

/// HMAC-SHA256 as lowercase hex.
pub fn hmac_hex(key: &str, message: &str) -> String {
    let k = ring::hmac::Key::new(ring::hmac::HMAC_SHA256, key.as_bytes());
    hex(ring::hmac::sign(&k, message.as_bytes()).as_ref())
}

/// Random text for ids, nonces and keys.
pub fn random(bytes: usize) -> String {
    let mut b = vec![0; bytes];
    getrandom::fill(&mut b).expect("a random number");
    hex(&b)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn certificate_is_read_by_the_tls_library() {
        let id = Identity::create();
        assert_eq!(id.fingerprint.len(), 64);
        let dir = std::env::temp_dir().join(format!("cs-id-{}", random(4)));
        let path = dir.join("id.json");
        let saved = Identity::load(&path);
        assert_eq!(Identity::load(&path).fingerprint, saved.fingerprint);
        let _ = std::fs::remove_dir_all(dir);
        assert!(super::super::tls::server(&id).is_ok());
    }

    #[test]
    fn hmac_matches_the_known_answer() {
        // RFC 4231, case 2.
        assert_eq!(hmac_hex("Jefe", "what do ya want for nothing?"), "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
    }
}
