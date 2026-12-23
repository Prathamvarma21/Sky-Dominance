#!/usr/bin/env python3
"""
SKY DOMINANCE - Original 60-Second Cinematic Orchestral Loop Synthesizer
Generates a seamless 60.0s stereo 16-bit PCM WAV soundtrack at 22,050 Hz:
  - 0..14s: Deep D-minor sub-strings & shimmering wide atmospheric pads
  - 14..34s: Rhythmic low-string ostinato, taiko percussion & rising horn motif
  - 34..54s: Full heroic brass & string theme soaring above mountains & clouds
  - 54..60s: Clean harmonic resolution & exact zero-click crossfade to loop start
Also exports subtle stereo thunder crack & turbine foley WAV assets.
"""

import array
import math
import os
import random
import wave

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
AUDIO_DIR = os.path.join(ROOT_DIR, "public", "assets", "audio")


def midi_to_hz(midi: float) -> float:
    return 440.0 * math.pow(2.0, (midi - 69.0) / 12.0)


def write_stereo_wav(path: str, sample_rate: int, left: list[float], right: list[float]) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    n = len(left)
    pcm = array.array("h")
    for i in range(n):
        lv = max(-0.98, min(0.98, left[i]))
        rv = max(-0.98, min(0.98, right[i]))
        pcm.append(int(lv * 32767))
        pcm.append(int(rv * 32767))
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm.tobytes())


def generate_theme() -> None:
    sr = 22050
    dur = 60.0
    n_samples = int(sr * dur)
    left = [0.0] * n_samples
    right = [0.0] * n_samples

    # 8-bar cinematic progression (2.5s per chord = 20s cycle x 3 phases = 60s exact)
    # Dm -> Bb -> F -> C -> Gm -> Dm -> Bb -> Asus4/A
    chords = [
        (38, [50, 57, 62, 65]),  # Dm
        (34, [46, 53, 58, 62]),  # Bb
        (41, [53, 60, 65, 69]),  # F
        (36, [48, 55, 60, 64]),  # C
        (43, [55, 58, 62, 67]),  # Gm
        (38, [50, 57, 62, 65]),  # Dm
        (34, [46, 53, 58, 62]),  # Bb
        (33, [45, 52, 57, 61]),  # A
    ]
    bar_sec = 2.5

    # Heroic melody notes over the main climax (30s..55s)
    melody = [
        (30.0, 2.5, 69), (32.5, 1.25, 70), (33.75, 1.25, 72),
        (35.0, 2.5, 74), (37.5, 2.5, 72),
        (40.0, 2.5, 69), (42.5, 1.25, 67), (43.75, 1.25, 69),
        (45.0, 3.5, 70), (48.5, 1.5, 69),
        (50.0, 2.5, 67), (52.5, 2.5, 65),
        (55.0, 4.5, 62),
    ]

    # Pre-render smooth orchestral string pads + bass + ostinato
    rng = random.Random(42)
    tau = math.tau

    for i in range(n_samples):
        t = i / float(sr)
        # Global intensity arc: atmospheric open -> build -> soaring peak -> seamless cadence
        if t < 12.0:
            intensity = 0.25 + 0.25 * (t / 12.0)
        elif t < 30.0:
            intensity = 0.50 + 0.35 * ((t - 12.0) / 18.0)
        elif t < 53.0:
            intensity = 0.85 + 0.15 * math.sin(((t - 30.0) / 23.0) * math.pi)
        else:
            intensity = 0.85 - 0.60 * ((t - 53.0) / 7.0)

        chord_idx = int(t / bar_sec) % len(chords)
        local_t = t % bar_sec
        root_midi, voices = chords[chord_idx]
        chord_env = math.sin(min(1.0, local_t / 0.35) * math.pi * 0.5) * math.sin(min(1.0, (bar_sec - local_t) / 0.25) * math.pi * 0.5)

        # Sub cello bass (two detuned warm saws filtered softly)
        f_bass = midi_to_hz(root_midi)
        bass = (
            math.sin(tau * f_bass * t) * 0.65
            + math.sin(tau * f_bass * 2.0 * t + 0.2) * 0.28
            + math.sin(tau * f_bass * 0.5 * t) * 0.35
        ) * 0.28

        # Wide stereo string ensemble
        str_l = 0.0
        str_r = 0.0
        for vi, m in enumerate(voices):
            f = midi_to_hz(m)
            det = 1.0 + (vi - 1.5) * 0.0022
            vibrato = 1.0 + 0.0025 * math.sin(tau * 4.6 * t + vi)
            val = (
                math.sin(tau * f * det * vibrato * t) * 0.62
                + math.sin(tau * f * 2.0 * det * t) * 0.22
                + math.sin(tau * f * 3.0 * det * t) * 0.08 * intensity
            )
            pan = (vi / max(1, len(voices) - 1))  # 0..1
            str_l += val * (1.0 - pan * 0.55)
            str_r += val * (0.45 + pan * 0.55)

        str_l *= 0.11 * chord_env * (0.65 + 0.45 * intensity)
        str_r *= 0.11 * chord_env * (0.65 + 0.45 * intensity)

        # Driving 8th-note low string pulse (14s..54s)
        pulse = 0.0
        if 14.0 <= t < 54.0:
            beat_dur = 0.3125
            bt = t % beat_dur
            p_env = math.exp(-bt * 12.0) * min(1.0, (t - 14.0) / 3.0) * min(1.0, (54.0 - t) / 3.0)
            f_ost = midi_to_hz(root_midi + 12)
            pulse = (math.sin(tau * f_ost * t) + 0.45 * math.sin(tau * f_ost * 2.0 * t)) * p_env * 0.14

        # Taiko / Timpani cinematic hits every 1.25s from 15s..52.5s
        drum = 0.0
        if 15.0 <= t < 53.0:
            hit_period = 1.25
            ht = t % hit_period
            if ht < 0.45:
                freq_drop = 92.0 * math.exp(-ht * 14.0) + 42.0
                d_env = math.exp(-ht * 9.5) * min(1.0, (t - 15.0) / 2.5)
                drum = math.sin(tau * freq_drop * ht) * d_env * 0.34 + (rng.random() * 2.0 - 1.0) * math.exp(-ht * 28.0) * 0.09

        # Seamless loop crossfade envelope on very first/last 0.4s
        loop_fade = 1.0
        if t < 0.4:
            loop_fade = t / 0.4
        elif t > dur - 0.4:
            loop_fade = (dur - t) / 0.4

        sig_l = (bass + str_l + pulse + drum) * loop_fade
        sig_r = (bass + str_r + pulse + drum) * loop_fade
        left[i] = sig_l
        right[i] = sig_r

    # Overlay soaring French-horn / brass melody
    for start_t, length_t, midi_note in melody:
        i0 = max(0, int(start_t * sr))
        i1 = min(n_samples, int((start_t + length_t) * sr))
        f_m = midi_to_hz(midi_note)
        for i in range(i0, i1):
            t = i / float(sr)
            lt = (t - start_t) / max(0.01, length_t)
            env = math.sin(min(1.0, lt * 4.5) * math.pi * 0.5) * math.sin(min(1.0, (1.0 - lt) * 3.0) * math.pi * 0.5)
            # Rich brass harmonics
            brass = (
                math.sin(tau * f_m * t) * 0.55
                + math.sin(tau * f_m * 2.0 * t) * 0.34
                + math.sin(tau * f_m * 3.0 * t) * 0.18
                + math.sin(tau * f_m * 4.0 * t) * 0.08
            ) * env * 0.18
            left[i] += brass * 0.92
            right[i] += brass * 1.04

    # Simple lush Schroeder-style stereo delay wash so strings & brass breathe
    delay_l = int(0.11 * sr)
    delay_r = int(0.17 * sr)
    for i in range(max(delay_l, delay_r), n_samples):
        left[i] += right[i - delay_l] * 0.24
        right[i] += left[i - delay_r] * 0.24

    # Soft limiter
    for i in range(n_samples):
        left[i] = math.tanh(left[i] * 1.05) * 0.85
        right[i] = math.tanh(right[i] * 1.05) * 0.85

    out_path = os.path.join(AUDIO_DIR, "sky_dominance_theme.wav")
    write_stereo_wav(out_path, sr, left, right)
    print(f"[AUDIO] Theme -> {out_path} ({os.path.getsize(out_path)//1024} KB)")


def generate_thunder_sfx() -> None:
    sr = 22050
    dur = 3.2
    n = int(sr * dur)
    rng = random.Random(77)
    left = [0.0] * n
    right = [0.0] * n
    lp_l = 0.0
    lp_r = 0.0
    for i in range(n):
        t = i / float(sr)
        crack = math.exp(-t * 14.0) * 0.95
        rumble = math.exp(-t * 1.25) * (0.65 + 0.35 * math.sin(t * 7.5))
        wl = rng.random() * 2.0 - 1.0
        wr = rng.random() * 2.0 - 1.0
        lp_l = lp_l * 0.94 + wl * 0.06
        lp_r = lp_r * 0.94 + wr * 0.06
        left[i] = math.tanh((wl * crack * 0.45 + lp_l * rumble * 4.2)) * 0.88
        right[i] = math.tanh((wr * crack * 0.45 + lp_r * rumble * 4.2)) * 0.88
    out_path = os.path.join(AUDIO_DIR, "thunder_crack.wav")
    write_stereo_wav(out_path, sr, left, right)
    print(f"[AUDIO] Thunder -> {out_path} ({os.path.getsize(out_path)//1024} KB)")


if __name__ == "__main__":
    generate_theme()
    generate_thunder_sfx()
