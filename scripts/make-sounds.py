"""Synthesizes Daymark's interface sounds into assets/sounds (16-bit mono WAV).

Run: python3 scripts/make-sounds.py
Every sound is generated from sine partials, so there are no third-party samples.
"""
import math
import os
import random
import struct
import wave

RATE = 44100
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'sounds')
random.seed(7)


def silence(seconds):
    return [0.0] * int(RATE * seconds)


def bell(freq, seconds, decay=6.0, gain=1.0, partials=((1, 1.0), (2.0, 0.35), (3.01, 0.12), (4.2, 0.05))):
    """A soft mallet/bell tone: a few partials with a quick attack and exponential decay."""
    out = []
    n = int(RATE * seconds)
    for i in range(n):
        t = i / RATE
        attack = min(1.0, t / 0.004)
        env = attack * math.exp(-decay * t)
        s = sum(a * math.sin(2 * math.pi * freq * m * t) * math.exp(-decay * (m - 1) * 0.6 * t) for m, a in partials)
        out.append(gain * env * s)
    return out


def sweep(f0, f1, seconds, gain=1.0, noise=0.0, decay=4.0):
    out, phase = [], 0.0
    n = int(RATE * seconds)
    for i in range(n):
        t = i / RATE
        f = f0 * (f1 / f0) ** (i / n)
        phase += 2 * math.pi * f / RATE
        env = min(1.0, t / 0.01) * math.exp(-decay * t)
        out.append(gain * env * (math.sin(phase) + noise * (random.random() * 2 - 1)))
    return out


def mix(*tracks):
    """Each track is (offset_seconds, samples)."""
    length = max(int(off * RATE) + len(s) for off, s in tracks)
    out = [0.0] * length
    for off, s in tracks:
        start = int(off * RATE)
        for i, v in enumerate(s):
            out[start + i] += v
    return out


def write(name, samples, level=0.5):
    peak = max(abs(v) for v in samples) or 1.0
    # Short fade-out so nothing clicks at the end.
    fade = int(RATE * 0.02)
    for i in range(fade):
        samples[-1 - i] *= i / fade
    os.makedirs(OUT, exist_ok=True)
    with wave.open(os.path.join(OUT, name + '.wav'), 'wb') as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(RATE)
        f.writeframes(b''.join(struct.pack('<h', int(max(-1, min(1, v / peak * level)) * 32767)) for v in samples))


def note(name):
    names = {'C': -9, 'D': -7, 'E': -5, 'F': -4, 'G': -2, 'A': 0, 'B': 2}
    return 440.0 * 2 ** ((names[name[0]] + (int(name[-1]) - 4) * 12) / 12)


# Task created: a warm two-note "da-dum" that lands on the fifth.
write('created', mix((0, bell(note('G4'), 0.5, 7, 0.8)), (0.13, bell(note('D5'), 0.9, 4.5))), 0.55)
# Task done: quick rising sparkle arpeggio.
write('done', mix(*[(i * 0.06, bell(note(n), 0.7, 6, 0.9 - i * 0.1)) for i, n in enumerate(['C6', 'E6', 'G6', 'C7'])]), 0.42)
# Saved / edited: two soft pops.
write('saved', mix((0, bell(note('A5'), 0.18, 22, 0.8)), (0.07, bell(note('E6'), 0.25, 18))), 0.4)
# Deleted: a gentle downward swoosh.
write('deleted', mix((0, sweep(700, 160, 0.32, 1.0, 0.25, 7)), (0.02, bell(note('E4'), 0.3, 12, 0.4))), 0.42)
# Focus started: rising swell into a bright ding.
write('start', mix((0, sweep(260, 880, 0.3, 0.6, 0.05, 3)), (0.24, bell(note('E6'), 0.8, 5))), 0.45)
# Pause / resume: one soft tap.
write('pause', bell(note('E5'), 0.2, 20), 0.35)
# Focus complete: a short celebratory chord and a high bell.
write('finish', mix((0, bell(note('C5'), 1.2, 3.5, 0.7)), (0.08, bell(note('E5'), 1.1, 3.5, 0.6)),
                    (0.16, bell(note('G5'), 1.0, 3.5, 0.6)), (0.32, bell(note('C6'), 1.2, 3))), 0.5)
# Checklist tick and toggles.
write('tick', bell(note('C7'), 0.07, 60, partials=((1, 1.0), (2.0, 0.2))), 0.3)
# Note saved: paper-like flick then a pop.
write('note', mix((0, sweep(1800, 900, 0.08, 0.3, 0.8, 30)), (0.05, bell(note('B5'), 0.3, 14))), 0.38)
# Recording start and stop.
write('record', mix((0, bell(note('A5'), 0.15, 25)), (0.09, bell(note('E6'), 0.2, 20))), 0.38)
write('stop', mix((0, bell(note('E6'), 0.15, 25)), (0.09, bell(note('A5'), 0.2, 20))), 0.38)
# Camera / photo added: a short shutter-like click.
write('photo', mix((0, sweep(3000, 1200, 0.05, 0.4, 1.0, 60)), (0.06, sweep(2400, 1000, 0.05, 0.4, 1.0, 60))), 0.35)
# Something went wrong: two low soft notes.
write('error', mix((0, bell(note('E4'), 0.25, 12)), (0.12, bell(note('C4'), 0.35, 10))), 0.4)
# Slider passed the end: a shimmer of stars.
write('sparkle', mix(*[(i * 0.035, bell(note(n), 0.35, 14, 0.6)) for i, n in enumerate(['E7', 'B6', 'G7', 'D7', 'B7'])]), 0.3)
print('wrote sounds to', os.path.normpath(OUT))
