"""Generate all SFX + music for CS 2 JAVA (numpy -> WAV 22050 Hz mono)."""
import numpy as np, wave, struct

SR = 22050
OUT = "assets/audio"

def save(name, data, sr=SR):
    data = np.clip(data, -1.0, 1.0)
    pcm = (data * 32767).astype(np.int16)
    with wave.open(f"{OUT}/{name}.wav", "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes(pcm.tobytes())
    print(name, len(pcm) / sr, "s")

def noise(n, seed=0):
    rng = np.random.default_rng(seed)
    return rng.standard_normal(n)

def env(n, a=0.005, d=None):
    t = np.arange(n) / SR
    e = np.exp(-t * (d or 30.0))
    attack = np.clip(t / a, 0, 1)
    return e * attack

def tone(freq, dur, vol=0.5, slide_to=None, wave_type="sine"):
    n = int(SR * dur)
    t = np.arange(n) / SR
    f = np.linspace(freq, slide_to or freq, n)
    ph = 2 * np.pi * np.cumsum(f) / SR
    if wave_type == "sine":
        s = np.sin(ph)
    elif wave_type == "square":
        s = np.sign(np.sin(ph)) * 0.6
    elif wave_type == "saw":
        s = 2 * (ph / (2 * np.pi) % 1.0) - 1
    else:
        s = np.sin(ph)
    return s * vol * env(n, d=6.0)

# --- gunshots ---
def shot(dur, vol, crack, body_freq, seed):
    n = int(SR * dur)
    nz = noise(n, seed) * env(n, a=0.002, d=18.0) * crack
    body = tone(body_freq, dur, vol=vol, slide_to=body_freq * 0.4, wave_type="sine")
    return nz + body

save("shot_pistol", shot(0.22, 0.5, 0.9, 220, 1))
save("shot_rifle", shot(0.30, 0.6, 1.0, 160, 2))
save("shot_awp", shot(0.70, 0.9, 1.2, 90, 3) + tone(60, 0.7, 0.5, slide_to=35))
save("shot_bot", shot(0.25, 0.35, 0.6, 180, 4))

# --- reload / dry fire / clicks ---
n = int(SR * 0.9)
s = np.zeros(n)
for at, f in [(0.05, 900), (0.35, 600), (0.65, 1200)]:
    i = int(at * SR)
    s[i:i+800] += tone(f, 0.05, 0.4, wave_type="square")[:800] * env(800, d=60)
save("reload", s)
save("dry_fire", tone(1400, 0.05, 0.35, wave_type="square"))

# --- hit / kill / hurt / death ---
save("hit", tone(2200, 0.06, 0.4, wave_type="square"))
_k = np.zeros(int(SR * 0.25))
_k[:len(tone(880, 0.09, 0.45))] += tone(880, 0.09, 0.45)
_off = int(SR * 0.07)
_k[_off:_off + len(tone(1320, 0.12, 0.45))] += tone(1320, 0.12, 0.45)
save("kill", _k)
save("hurt", tone(140, 0.15, 0.5, slide_to=90, wave_type="saw"))
save("death", tone(320, 0.7, 0.5, slide_to=60, wave_type="saw"))
_h = np.zeros(int(SR * 0.15))
_h[:len(tone(2600, 0.05, 0.45))] += tone(2600, 0.05, 0.45)
_off = int(SR * 0.05)
_h[_off:_off + len(tone(1800, 0.08, 0.4))] += tone(1800, 0.08, 0.4)
save("headshot", _h)

# --- footsteps ---
for i, seed in enumerate([11, 12]):
    n = int(SR * 0.09)
    save(f"step{i+1}", noise(n, seed) * env(n, a=0.004, d=45) * 0.35)

# --- bomb ---
save("beep", tone(1200, 0.08, 0.5, wave_type="square"))
n = int(SR * 1.6)
boom = noise(n, 21) * env(n, a=0.01, d=3.5) * 1.2 + tone(55, 1.6, 0.8, slide_to=28)
save("explode", boom)

# --- round jingles ---
def jingle(freqs, note_dur=0.14, vol=0.4):
    parts = [tone(f, note_dur + 0.1, vol) for f in freqs]
    out = np.zeros(int(SR * (note_dur * len(freqs) + 0.3)))
    for i, p in enumerate(parts):
        st = int(i * note_dur * SR)
        out[st:st+len(p)] += p[:len(out)-st]
    return out

save("round_win", jingle([523, 659, 784, 1046], 0.13))
save("round_lose", jingle([392, 330, 262, 196], 0.16))
save("buy", jingle([1046, 1568], 0.08, 0.35))
save("plant_done", jingle([784, 1046, 1318], 0.09))

# --- music loops ---
def music_loop(name, bpm, chords, bass_notes, dur_bars=8, seed=5):
    """Simple synth loop: pad chords + bass + hats + kick."""
    beat = 60.0 / bpm
    total = int(SR * beat * 4 * dur_bars)
    out = np.zeros(total)
    rng = np.random.default_rng(seed)
    def add(sig, at_sec, vol=1.0):
        st = int(at_sec * SR)
        en = min(total, st + len(sig))
        out[st:en] += sig[:en-st] * vol
    for bar in range(dur_bars):
        chord = chords[bar % len(chords)]
        bass = bass_notes[bar % len(bass_notes)]
        bar_t = bar * 4 * beat
        # pad
        for f in chord:
            n = int(SR * 4 * beat)
            t = np.arange(n) / SR
            pad = (np.sin(2*np.pi*f*t) + 0.5*np.sin(2*np.pi*f*2*t) + 0.25*np.sin(2*np.pi*f*3*t)) * 0.12
            pad *= np.clip(np.sin(np.pi * t / (4*beat)), 0, 1) ** 0.5
            add(pad, bar_t)
        # bass on beats 1 and 3
        for b in (0, 2):
            add(tone(bass, beat*1.8, 0.35, wave_type="saw"), bar_t + b*beat)
        # kick on beats
        for b in range(4):
            add(tone(120, 0.12, 0.5, slide_to=45), bar_t + b*beat)
        # hats offbeat
        for b in range(4):
            n = int(SR * 0.05)
            add(noise(n, seed + bar*10 + b) * env(n, d=80) * 0.12, bar_t + b*beat + beat/2)
    # normalize
    out = out / (np.max(np.abs(out)) + 1e-9) * 0.7
    save(name, out)

# Am - F - C - G progression (menu, chill)
music_loop("music_menu", 92,
           [[220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7], [196, 246.9, 293.7]],
           [55, 43.65, 65.4, 49], dur_bars=8, seed=5)
# Dm - Bb - Gm - A (game, tense)
music_loop("music_game", 128,
           [[146.8, 174.6, 220], [116.5, 146.8, 174.6], [98, 116.5, 146.8], [110, 138.6, 164.8]],
           [36.7, 29.1, 24.5, 27.5], dur_bars=8, seed=9)

print("audio done")
