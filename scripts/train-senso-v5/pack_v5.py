#!/usr/bin/env python3
"""Empacota vito_minilaya.bin (MLYA v1) + vito_senso.bin (VSNS v3) em vito_senso_v5.bin (VSNS v5)."""

from __future__ import annotations

import pathlib
import struct
import sys
import zlib

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
MLYA_PATH = REPO_ROOT / "backend" / "configs" / "models" / "vito_minilaya.bin"
VSNS3_PATH = REPO_ROOT / "backend" / "configs" / "models" / "vito_senso.bin"
OUT_PATH = REPO_ROOT / "backend" / "configs" / "models" / "vito_senso_v5.bin"


class Reader:
    def __init__(self, buf: bytes) -> None:
        self.buf = buf
        self.pos = 0

    def take(self, n: int) -> bytes:
        if self.pos + n > len(self.buf):
            raise ValueError(f"EOF inesperado em pos={self.pos}, need={n}, len={len(self.buf)}")
        chunk = self.buf[self.pos : self.pos + n]
        self.pos += n
        return chunk

    def u8(self) -> int:
        return struct.unpack("<B", self.take(1))[0]

    def u16(self) -> int:
        return struct.unpack("<H", self.take(2))[0]

    def u32(self) -> int:
        return struct.unpack("<I", self.take(4))[0]

    def f32(self) -> float:
        return struct.unpack("<f", self.take(4))[0]

    def str_exact(self, n: int) -> bytes:
        return self.take(n)

    def str16(self) -> bytes:
        return self.take(self.u16())

    def bytes_f32(self, count: int) -> bytes:
        return self.take(count * 4)

    def bytes_i8(self, count: int) -> bytes:
        return self.take(count)


def parse_header(raw: bytes, expected_magic: bytes, expected_version: int) -> bytes:
    if len(raw) < 16 or raw[:4] != expected_magic:
        raise ValueError(f"magic inválido: {raw[:4]!r}")
    version, crc, payload_len = struct.unpack("<III", raw[4:16])
    if version != expected_version:
        raise ValueError(f"versão inválida: {version} (esperado {expected_version})")
    payload = raw[16:]
    if len(payload) != payload_len:
        raise ValueError(f"tamanho de payload inválido: {len(payload)} != {payload_len}")
    actual_crc = zlib.crc32(payload) & 0xFFFFFFFF
    if actual_crc != crc:
        raise ValueError(f"CRC32 inválido: {actual_crc:#x} != {crc:#x}")
    return payload


def main() -> int:
    mlya_payload = parse_header(MLYA_PATH.read_bytes(), b"MLYA", 1)
    vsns_payload = parse_header(VSNS3_PATH.read_bytes(), b"VSNS", 3)

    rm = Reader(mlya_payload)
    m_embed = rm.u16()
    m_feat = rm.u16()
    m_vocab_size = rm.u32()
    m_vocab = [rm.str16() for _ in range(m_vocab_size)]
    m_scales = rm.bytes_f32(m_vocab_size)
    m_emb = rm.bytes_i8(m_vocab_size * m_embed)
    m_num_heads = rm.u16()
    m_linear_heads = []
    for _ in range(m_num_heads):
        name_len = rm.u16()
        head_type = rm.u8()
        k = rm.u16()
        in_dim = rm.u16()
        temp_bytes = rm.take(4)
        name = rm.str_exact(name_len)
        labels = [rm.str16() for _ in range(k)]
        weights = rm.bytes_f32(k * in_dim)
        bias = rm.bytes_f32(k)
        m_linear_heads.append((name, head_type, k, in_dim, temp_bytes, labels, weights, bias))

    rv = Reader(vsns_payload)
    v_embed = rv.u16()
    v_feat = rv.u16()
    v_ctx = rv.u16()
    v_bigram = rv.u16()
    v_hidden = rv.u16()
    v_vocab_size = rv.u32()
    v_vocab = [rv.str16() for _ in range(v_vocab_size)]
    v_idf = rv.bytes_f32(v_vocab_size)
    v_scales = rv.bytes_f32(v_vocab_size)
    v_emb = rv.bytes_i8(v_vocab_size * v_embed)
    v_num_heads = rv.u16()
    v_mlp_heads = []
    for _ in range(v_num_heads):
        name_len = rv.u16()
        k = rv.u16()
        in_dim = rv.u16()
        name = rv.str_exact(name_len)
        labels = [rv.str16() for _ in range(k)]
        w1 = rv.bytes_f32(v_hidden * in_dim)
        b1 = rv.bytes_f32(v_hidden)
        w2 = rv.bytes_f32(k * v_hidden)
        b2 = rv.bytes_f32(k)
        v_mlp_heads.append((name, k, in_dim, labels, w1, b1, w2, b2))

    # Validação estrita: vocab, scales e embInt8 devem ser idênticos.
    if (m_embed, m_feat, m_vocab_size) != (v_embed, v_feat, v_vocab_size):
        raise ValueError("Dimensões divergentes entre MLYA v1 e VSNS v3")
    if m_vocab != v_vocab:
        raise ValueError("Vocabulário divergente entre MLYA v1 e VSNS v3")
    if m_scales != v_scales:
        raise ValueError("Scales divergentes entre MLYA v1 e VSNS v3")
    if m_emb != v_emb:
        raise ValueError("Embeddings INT8 divergentes entre MLYA v1 e VSNS v3")

    out = bytearray()
    out += struct.pack("<HHHHHI", m_embed, m_feat, v_ctx, v_bigram, v_hidden, m_vocab_size)
    for tok in m_vocab:
        out += struct.pack("<H", len(tok)) + tok
    out += v_idf
    out += v_scales
    out += v_emb

    out += struct.pack("<H", len(m_linear_heads))
    for name, head_type, k, in_dim, temp_bytes, labels, weights, bias in m_linear_heads:
        out += struct.pack("<HBHH", len(name), head_type, k, in_dim) + temp_bytes + name
        for lbl in labels:
            out += struct.pack("<H", len(lbl)) + lbl
        out += weights
        out += bias

    out += struct.pack("<H", len(v_mlp_heads))
    for name, k, in_dim, labels, w1, b1, w2, b2 in v_mlp_heads:
        out += struct.pack("<HHH", len(name), k, in_dim) + name
        for lbl in labels:
            out += struct.pack("<H", len(lbl)) + lbl
        out += w1
        out += b1
        out += w2
        out += b2

    compressed = zlib.compress(bytes(out), level=9)
    crc = zlib.crc32(compressed) & 0xFFFFFFFF
    header = b"VSNS" + struct.pack("<III", 5, crc, len(compressed))
    OUT_PATH.write_bytes(header + compressed)

    total_kb = len(header + compressed) / 1024.0
    print(f"OK: {OUT_PATH} ({len(header + compressed)} bytes / {total_kb:.1f} KB, raw={len(out)} bytes)")
    print(f"    embed={m_embed} feat={m_feat} ctx={v_ctx} bigram={v_bigram} hidden={v_hidden} vocab={m_vocab_size}")
    print(f"    linear_heads={len(m_linear_heads)} mlp_heads={len(v_mlp_heads)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
