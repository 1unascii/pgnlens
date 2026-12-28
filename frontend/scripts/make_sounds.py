"""Make PGN Lens's own board sounds into public/sound/pgnlens/ (so no third-party sound licences).

Run from the frontend folder:  python scripts/make_sounds.py   (needs: pip install lameenc)
Move is a short wooden knock, Capture two knocks, Check a soft chime, Error a low buzz.
Written as MP3: the server (nginx) and whitenoise both know .mp3 as audio/mpeg, but send .wav
as application/octet-stream, which Safari may refuse to play.
"""
import math
import random
import struct

import lameenc

random.seed(7)
SR = 22050


def write(name, samples):
    peak = max(abs(s) for s in samples) or 1
    pcm = b''.join(struct.pack('<h', int(s / peak * 0.9 * 32767)) for s in samples)
    enc = lameenc.Encoder()
    enc.set_bit_rate(96)
    enc.set_in_sample_rate(SR)
    enc.set_channels(1)
    enc.set_quality(2)
    with open(f'public/sound/pgnlens/{name}.mp3', 'wb') as f:
        f.write(enc.encode(pcm) + enc.flush())


def knock(f, dur, decay, noise=0.6):
    out = []
    for i in range(int(SR * dur)):
        t = i / SR
        tone = (math.sin(2 * math.pi * f * t) + 0.5 * math.sin(2 * math.pi * f * 2.7 * t)) * (1 - noise)
        out.append((tone + noise * random.uniform(-1, 1) * math.exp(-t * decay * 3)) * math.exp(-t * decay))
    return out


def mix(*parts):
    out = [0.0] * (max(len(p) for _, p in parts) + max(o for o, _ in parts))
    for offset, p in parts:
        for i, s in enumerate(p):
            out[offset + i] += s
    return out


write('Move', knock(420, 0.12, 45))
write('Capture', mix((0, knock(300, 0.16, 35, 0.7)), (int(SR * 0.035), knock(520, 0.12, 50))))
write('Check', [(math.sin(2 * math.pi * 880 * i / SR) + 0.6 * math.sin(2 * math.pi * 1320 * i / SR))
                * math.exp(-i / SR * 9) for i in range(int(SR * 0.35))])
write('Error', [(1 if math.sin(2 * math.pi * 140 * i / SR) > 0 else -1) * 0.5 * math.exp(-i / SR * 12)
                for i in range(int(SR * 0.18))])
