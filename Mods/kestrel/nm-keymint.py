#!/usr/bin/env python3
"""NM Kestrel key minter. Uses our own EC P-256 key pair."""
import base64, os, time, sys
from cryptography.hazmat.primitives.asymmetric import ec, utils as ec_utils
from cryptography.hazmat.primitives import hashes, serialization

KEY_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "nm-key.pem")

def b64u(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")

def mint(hwid="", note="NM bypass"):
    with open(KEY_FILE, "rb") as f:
        key = serialization.load_pem_private_key(f.read(), password=None)
    key_id = os.urandom(8).hex()
    issued = str(int(time.time()))
    payload = f"ks1\n{key_id}\n{issued}\n{hwid}\n{note}"
    payload_b64 = b64u(payload.encode("utf-8"))
    msg = f"KST1.{payload_b64}".encode("ascii")
    sig = key.sign(msg, ec.ECDSA(hashes.SHA256()))
    sig_b64 = b64u(sig)
    return f"KST1.{payload_b64}.{sig_b64}"

if __name__ == "__main__":
    hwid = sys.argv[1] if len(sys.argv) > 1 else ""
    note = sys.argv[2] if len(sys.argv) > 2 else "NM bypass"
    token = mint(hwid, note)
    print(token)
