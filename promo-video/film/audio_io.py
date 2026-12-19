import numpy as np, struct
def read(path):
    b = open(path, 'rb').read()
    assert b[:4] == b'RIFF' and b[8:12] == b'WAVE'
    i = 12; fmt = None; data = None
    while i < len(b):
        cid, sz = b[i:i+4], struct.unpack('<I', b[i+4:i+8])[0]
        body = b[i+8:i+8+sz]
        if cid == b'fmt ':
            tag, ch, sr, _, _, bits = struct.unpack('<HHIIHH', body[:16])
            if tag == 0xFFFE: tag = struct.unpack('<H', body[24:26])[0]
            fmt = (tag, ch, sr, bits)
        elif cid == b'data':
            data = body
        i += 8 + sz + (sz & 1)
    tag, ch, sr, bits = fmt
    if tag == 3 and bits == 32: x = np.frombuffer(data, '<f4')
    elif tag == 1 and bits == 16: x = np.frombuffer(data, '<i2') / 32768.0
    elif tag == 1 and bits == 24:
        a = np.frombuffer(data, np.uint8).reshape(-1, 3)
        v = (a[:, 0].astype(np.int32) | (a[:, 1].astype(np.int32) << 8) | (a[:, 2].astype(np.int32) << 16))
        x = np.where(v >= 1 << 23, v - (1 << 24), v) / float(1 << 23)
    else: raise ValueError(fmt)
    return x.reshape(-1, ch).astype(np.float64), sr
def write(path, x, sr=48000):
    x = np.asarray(x, np.float64)
    if x.ndim == 1: x = x[:, None]
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2').tobytes()
    ch = x.shape[1]
    hdr = b'RIFF' + struct.pack('<I', 36 + len(pcm)) + b'WAVE' + b'fmt ' + struct.pack('<IHHIIHH', 16, 1, ch, sr, sr * ch * 2, ch * 2, 16) + b'data' + struct.pack('<I', len(pcm))
    open(path, 'wb').write(hdr + pcm)
