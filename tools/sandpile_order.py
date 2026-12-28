"""Regenerate the exact order offered in the Abelian Sandpiles post.

Run python3 tools/sandpile_order.py. No external packages required.
"""

from math import isqrt
from pathlib import Path
import sys


def residue(p):
    # Over a field containing a primitive 512th root w, the eigenvalues
    # of the path adjacency matrix are w^j + w^-j for j = 1, ..., 255.
    for a in range(2, p):
        w = pow(a, (p - 1) // 512, p)
        if pow(w, 256, p) != 1:
            break
    base = (w + pow(w, -1, p)) % p
    prev, curr = 2, base
    result = 1
    for j in range(1, 256):
        # Evaluate the path characteristic polynomial at 4 minus the
        # jth eigenvalue. P_255(x) = x P_127(x² - 2), and so on.
        x = (4 - curr) % p
        for _ in range(8):
            result = result * x % p
            x = (x * x - 2) % p
        prev, curr = curr, (base * curr - prev) % p
    return result


def order():
    # Reconstruct by the Chinese remainder theorem. Hadamard's bound
    # on the positive definite reduced Laplacian is 4^(255²).
    modulus, result = 1, 0
    p = 2**30 + 1
    while modulus <= 4 ** (255**2):
        p += 512
        if any(p % i == 0 for i in range(3, isqrt(p) + 1, 2)):
            continue
        result += modulus * ((residue(p) - result % p) * pow(modulus, -1, p) % p)
        modulus *= p
    return result


if __name__ == "__main__":
    if hasattr(sys, "set_int_max_str_digits"):
        sys.set_int_max_str_digits(40_000)
    path = Path(__file__).resolve().parents[1] / "web/src/data/sandpile-order-255.txt"
    path.write_text(str(order()) + "\n", encoding="ascii")
