# Audio, beat sync and sound design

Read when the piece has music, voice, effects, captions, or audio-reactive visuals. Sound carries half of a piece's energy: a hit without its transient is a twitch, and a cut on a whoosh feels twice as fast. This skill places and mixes sound. It does not license or generate it. Sources come from the user, a licensed library, or a generation workflow with an agreed budget. A local analyzer such as the `earshot` CLI can analyze and compare sounds.

## Workflows

- **Music-led** (trailers, hype, music pieces, logo stings): mark beats, bars, and sections first, then hang the beat sheet on them.
- **Voice-led** (explainers, walkthroughs, courses): time the real narration or an agreed scratch track, then add picture and score around it.
- **Picture-led**: lock the picture, then design sound against it.

Record the workflow and the audio source hashes in the project record. Re-check sync whenever the source audio or the edit changes.

## Beat grid

Compute each beat from its origin: `beat(n, bpm, offset)` in `motion.js` gives `offset + n × 60 / bpm`. Never add a rounded frame interval repeatedly: at 30 fps and 128 BPM a beat is 14.0625 frames, and adding 14 for 64 beats lands on frame 896 instead of 900.

- Visual hits land on the beat's frame (`frameAt(t)` rounds down) or one frame earlier, never later. Viewers forgive sound that trails picture slightly. They do not forgive picture that trails sound.
- Durations as whole beats or simple fractions (½, ¼) keep moves locked to the music. 120 BPM is 30 frames per beat at 60 fps, and 125 BPM is 28.8 frames, so prefer tempos with whole frames per beat when you choose the music.
- Vary accents across sections: cut on every 2-4 beats in verses, every beat in choruses, half beats only at the peak.
- When an analyzer is installed, use its beat and onset output and check half-time and double-time readings by ear against the track. Without one, take the BPM and the first downbeat from the user or the track's metadata, then confirm against the waveform's transients (the `earshot` CLI can find them).

## Sound vocabulary and placement

| Sound | Use | Placement |
|---|---|---|
| Whoosh / swish | transitions, whips, fast moves | the loudest point on the velocity peak or the cut; starts 6-12 frames before |
| Riser / uplifter | builds into a hit | 1-4 bars; ends exactly on the hit, or one beat early to leave a gap of silence |
| Reverse cymbal / reverse reverb | sucks into a reveal | 0.5-2 s; ends on the hit frame |
| Impact / boom | slams, title cards, big cuts | transient on the contact frame; layer sub (40-80 Hz thump), mid (punch), and top (crack); 0.5-2 s tail |
| Sub drop | the peak, logo landings | under the impact, 1-2 s |
| Braam / hit with reverb | trailer cards | on the cut; let the tail ring under the next shot |
| Tick / pop / click | word pops, counters, UI | on each event; vary pitch ±1-2 semitones and level ±2 dB so repeats do not sound machine-made |
| Glitch stutter | glitch frames | frame-locked to the visual bursts |
| Swell / pad | elegant reveals | fades in under the move and resolves on the landing |
| Silence | the moment before the biggest hit | 0.2-0.5 s drop-out of music and effects |

- Spot the events that change the meaning or weight of a shot. Leave supporting motion quiet. For extra mass, keep the sharp attack on contact and audition a low layer 1-2 frames later. Remove the delay if it reads as a second hit.
- Sound and picture escalate together: the energy arc in `craft.md` applies to the mix too.
- Mute the piece to check that the action and payoff read. Restore sound and compare the impact on small speakers, where the low layer may disappear.

## Sync tolerances

Broadcast practice (EBU R37) allows audio up to 40 ms early and 60 ms late. Viewers detect audio about 45 ms early or 125 ms late (ITU-R BT.1359). Treat one frame (16.7 ms at 60 fps) as the target for effects on hits, and check the encoded file, because trims, range exports, and codec priming can shift audio. Matching stream start times is not proof of sync. Inspect the transient positions on the final file.

## Mix

- Keep stems and masters. Trim leading silence deliberately; place transients, not file starts.
- For dialogue edits, bridge gaps with matching room tone. Listen through the cut with the score muted before adding motivated Foley, ambience and music.
- Under voice, duck music 8-12 dB with an attack of 50-100 ms and a release of 300-500 ms. Speech intelligibility beats music level.
- Leave 1-3 dB of headroom before loudness finalization. Never clip the impacts; a limiter flattens them into mush.
- Fades on effects: `python <skill>/scripts/media.py audio fx.wav --output fx-ready.wav --fade-in 0.01 --fade-out 0.15`. The helper bounds overlapping fades to the source length. Write each output to a fresh path.

## Loudness targets

| Destination | Integrated | True peak |
|---|---|---|
| YouTube, Spotify, most streaming | -14 LUFS | -1 dBTP |
| Instagram, TikTok, social uploads | -14 LUFS | -1 dBTP |
| Web embeds, presentations, podcasts | -16 LUFS | -1 dBTP |
| Broadcast, Europe (EBU R128) | -23 LUFS ±0.5 | -1 dBTP |
| Broadcast, US (ATSC A/85) | -24 LKFS ±2 | -2 dBTP |

A delivery spec from the client overrides this table. `media.py` finalizes in two passes and checks the encoded result. FFmpeg's [loudnorm](https://ffmpeg.org/ffmpeg-filters.html#loudnorm) falls back to dynamic processing when a linear gain cannot meet the target, so read its report. Set the output sample rate explicitly (48 kHz for video). Mux the mix with `render.mjs --audio` and verify with `media.py verify --expect-audio present --lufs <target> --peak <tp>`.

## Captions

- Use the real transcript and reviewed timestamps.
- At most 2 lines and ≤ 42 characters per line; 17-20 characters per second for adults, 13-15 for children.
- Social vertical: burn in captions of 1-3 words per page inside the vertical safe box, with the active word highlighted in a stable block (`techniques.md`).
- Deliver sidecar (SRT or VTT) or burned-in captions as the request asks. Do not produce every format by default.
- Audio-reactive visuals: analyze the audio offline into per-frame data, smooth it with attack and release, and read `data[frame]` in a seek hook (`techniques.md`).
