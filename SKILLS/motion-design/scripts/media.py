#!/usr/bin/env python3
"""Inspect, sample, prepare, and verify media with Python stdlib and FFmpeg.

Every command emits JSON. Exit 0 means its stated checks passed; exit 2 means
an input, tool, or acceptance failure. This does not perform aesthetic review.
"""

import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import re
import struct
import subprocess
import sys
import tempfile
import threading
from collections import deque
from fractions import Fraction
from html.parser import HTMLParser


class MediaError(Exception):
    pass


def number(value):
    try:
        result = float(value)
        return result if math.isfinite(result) else None
    except (ValueError, TypeError):
        return None


def digest(path):
    with Path(path).open('rb') as source:
        return hashlib.file_digest(source, 'sha256').hexdigest()


def call(argv, timeout=300):
    try:
        result = subprocess.run([str(a) for a in argv], capture_output=True,
                                encoding='utf-8', errors='replace', timeout=timeout)
    except (OSError, subprocess.TimeoutExpired) as error:
        raise MediaError(str(error)) from error
    if result.returncode:
        raise MediaError(f'{Path(argv[0]).name} exited {result.returncode}: '
                         f'{result.stderr[-5000:]}')
    return result


class CompositionParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.compositions = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if 'data-composition-id' in attrs:
            self.compositions.append(attrs)


def composition(path, composition_id=None):
    parser = CompositionParser()
    parser.feed(Path(path).read_text(encoding='utf-8'))
    roots = parser.compositions
    if composition_id:
        roots = [r for r in roots if r['data-composition-id'] == composition_id]
    if len(roots) != 1:
        raise MediaError('Select one native composition with --composition-id; '
                         f'found {len(roots)} candidates in {path}')
    root = roots[0]
    try:
        fps = Fraction(root['data-fps'])
        duration = Fraction(root['data-duration'])
        width, height = int(root['data-width']), int(root['data-height'])
    except (KeyError, ValueError, ZeroDivisionError) as error:
        raise MediaError('Native composition needs explicit width, height, duration, and fps') from error
    frames = duration * fps
    if min(fps, duration, width, height) <= 0 or abs(frames - round(frames)) > .0001:
        raise MediaError('Composition dimensions and timing must be positive; duration must end on a whole frame')
    return {'id': root['data-composition-id'], 'width': width, 'height': height,
            'fps': str(fps), 'frames': round(frames), 'duration': float(duration),
            'source': str(Path(path).resolve()), 'sha256': digest(path)}


class Media:
    def __init__(self, ffmpeg='ffmpeg', ffprobe='ffprobe', timeout=300):
        self.ffmpeg, self.ffprobe, self.timeout = ffmpeg, ffprobe, timeout

    def run(self, *args):
        return call([self.ffmpeg, '-hide_banner', '-nostdin', *args], self.timeout)

    def metadata(self, path, count=False):
        path = Path(path).resolve()
        if not path.is_file():
            raise MediaError(f'Missing file: {path}')
        args = [self.ffprobe, '-v', 'error', '-show_streams', '-show_format', '-of', 'json']
        if count:
            args += ['-count_frames']
        try:
            data = json.loads(call([*args, str(path)], self.timeout).stdout)
        except json.JSONDecodeError as error:
            raise MediaError(f'Invalid FFprobe response: {path}') from error
        data['path'] = str(path)
        return data

    def decode(self, path):
        self.run('-v', 'error', '-xerror', '-err_detect', 'explode', '-i', path,
                 '-map', '0:v?', '-map', '0:a?', '-f', 'null', '-')

    def loudness(self, path, lufs=-16, peak=-1, lra=11):
        result = self.run('-v', 'info', '-i', path, '-map', '0:a:0', '-vn', '-af',
                          f'loudnorm=I={lufs}:TP={peak}:LRA={lra}:print_format=json', '-f', 'null', '-')
        matches = re.findall(r'\{\s*"input_i".*?\}', result.stderr, re.S)
        if not matches:
            raise MediaError('FFmpeg returned no loudness measurement')
        raw = json.loads(matches[-1])
        return {'integrated_lufs': number(raw['input_i']), 'true_peak_dbtp': number(raw['input_tp']),
                'range_lu': number(raw['input_lra']), 'threshold_lufs': number(raw['input_thresh']),
                'raw': raw}


def streams(meta, kind):
    return [s for s in meta.get('streams', []) if s.get('codec_type') == kind]


def duration(meta, stream=None):
    result = number((stream or {}).get('duration'))
    if result is None:
        result = number(meta.get('format', {}).get('duration'))
    if result is None or result <= 0:
        raise MediaError('Media has no positive finite duration')
    return result


def probe(media, args):
    results = []
    for input_path in args.inputs:
        path = Path(input_path).resolve()
        item = {'path': str(path), 'ok': False}
        try:
            if not path.is_file():
                item['classification'] = 'missing'
                raise MediaError(f'Missing file: {path}')
            meta = media.metadata(path)
            media.decode(path)
            video, audio = streams(meta, 'video'), streams(meta, 'audio')
            item.update(metadata=meta, sha256=digest(path), classification='valid', ok=True)
            if not audio:
                item['classification'] = 'no_audio'
            else:
                item['loudness'] = media.loudness(path)
                peak = item['loudness']['true_peak_dbtp']
                if peak is None or peak <= args.silence_floor:
                    item['classification'] = 'silent'
            item['ok'] = not ((args.require_audio and not audio) or
                              (args.require_video and not video) or
                              (args.require_audible and item['classification'] in ('silent', 'no_audio')))
        except MediaError as error:
            item['ok'] = False
            item.setdefault('classification', 'corrupt')
            item['error'] = str(error)
        results.append(item)
    return {'ok': all(item['ok'] for item in results), 'files': results,
            'coverage': {'decode': 'all audio and video streams', 'loudness': 'first audio stream, full duration'}}


def output_path(value, sources=()):
    path = Path(value).resolve()
    if path in [Path(s).resolve() for s in sources]:
        raise MediaError('Output must differ from every source')
    if path.exists():
        raise MediaError(f'Output already exists; choose a new revision: {path}')
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def contact_sheet(media, args):
    source = Path(args.input).resolve()
    meta = media.metadata(source, count=True)
    video = streams(meta, 'video')
    if not video:
        raise MediaError('Contact sheets need a video stream')
    fps = Fraction(video[0]['avg_frame_rate'])
    frames = int(video[0].get('nb_read_frames', 0))
    if fps <= 0 or frames <= 0:
        raise MediaError('Cannot determine video frames and rate')
    if args.interval <= 0 or args.columns < 1 or args.rows < 1 or args.width < 64:
        raise MediaError('Interval, grid, and thumbnail size must be positive')
    step = max(1, round(args.interval * float(fps)))
    selected = list(range(0, frames, step))
    if selected[-1] != frames - 1:
        selected.append(frames - 1)
    target = output_path(args.output, [source])
    capacity = args.columns * args.rows
    thumb_height = round(args.width * int(video[0]['height']) / int(video[0]['width']))
    thumb_height += thumb_height % 2
    samples, pages = [], []
    # Build a complete directory beside its final destination, then publish it.
    with tempfile.TemporaryDirectory(prefix='.motion-sheet-', dir=target.parent) as temp:
        temp = Path(temp)
        content = temp / 'result'
        content.mkdir()
        for page_number, offset in enumerate(range(0, len(selected), capacity), 1):
            page_frames = selected[offset:offset + capacity]
            for slot, frame in enumerate(page_frames):
                label = temp / f'label-{slot}.txt'
                seconds = frame / float(fps)
                label.write_text(f'{seconds:07.3f} s  |  frame {frame}', encoding='utf-8')
                # Use a relative text file in the owned temp directory: no drive-letter escaping.
                filter_chain = (f'scale={args.width}:{thumb_height}:force_original_aspect_ratio=decrease,'
                                f'pad={args.width}:{thumb_height + 28}:0:0:color=0x171b22,'
                                f'drawtext=textfile=label-{slot}.txt:fontcolor=white:fontsize=16:x=8:y={thumb_height + 5}')
                cmd = [media.ffmpeg, '-hide_banner', '-nostdin', '-v', 'error',
                       '-ss', f'{seconds:.9f}', '-i', str(source), '-frames:v', '1', '-vf', filter_chain,
                       str(temp / f'thumb-{slot:03d}.png')]
                # The child CWD only resolves our generated label, never the input/output paths.
                try:
                    result = subprocess.run(cmd, cwd=temp, capture_output=True, encoding='utf-8',
                                            errors='replace', timeout=media.timeout)
                except (OSError, subprocess.TimeoutExpired) as error:
                    raise MediaError(str(error)) from error
                if result.returncode:
                    raise MediaError(result.stderr[-3000:])
                samples.append({'frame': frame, 'seconds': seconds, 'page': page_number, 'slot': slot})
            page = f'page-{page_number:03d}.png'
            media.run('-v', 'error', '-framerate', '1', '-i', temp / 'thumb-%03d.png', '-vf',
                      f'tile={args.columns}x{args.rows}:nb_frames={len(page_frames)}:padding=8:margin=8:color=0x171b22',
                      '-frames:v', '1', content / page)
            pages.append({'path': page, 'samples': len(page_frames)})
            for thumbnail in temp.glob('thumb-*.png'):
                thumbnail.unlink()
        report = {'ok': True, 'source': str(source), 'sha256': digest(source), 'fps': str(fps),
                  'frame_count': frames, 'pages': pages, 'samples': samples,
                  'coverage': {'kind': 'uniform samples plus final frame', 'complete_sample_schedule': True,
                               'step_frames': step, 'first_frame': selected[0], 'last_frame': selected[-1],
                               'unsampled_between_frames': True}}
        (content / 'index.json').write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding='utf-8')
        os.rename(content, target)
    report['index'] = str(target / 'index.json')
    return report


def audio(media, args):
    source = Path(args.input).resolve()
    target = output_path(args.output, [source])
    meta = media.metadata(source)
    sound = streams(meta, 'audio')
    if len(sound) != 1:
        raise MediaError('Prepare or finalize one explicit audio track; mix stems with the engine first')
    video = streams(meta, 'video')
    native = composition(args.composition, args.composition_id) if args.composition else None
    length = native['duration'] if native else duration(meta, video[0] if video else sound[0])
    if native and video and abs(duration(meta, video[0]) - length) > 1 / float(Fraction(native['fps'])) + .001:
        raise MediaError('Video duration differs from the native composition; repair the render before audio finalization')
    if min(args.fade_in, args.fade_out) < 0 or not all(math.isfinite(n) for n in (args.fade_in, args.fade_out, args.gain_db)):
        raise MediaError('Fades and gain must be finite; fades cannot be negative')
    if args.mode == 'prepare':
        length = duration(meta, sound[0])
    fade_in, fade_out = args.fade_in, args.fade_out
    if fade_in + fade_out > length:
        ratio = length / (fade_in + fade_out)
        fade_in *= ratio
        fade_out *= ratio
    chain = [f'atrim=duration={length}', 'asetpts=PTS-STARTPTS', f'volume={args.gain_db}dB']
    if fade_in:
        chain.append(f'afade=t=in:st=0:d={fade_in}')
    if fade_out:
        chain.append(f'afade=t=out:st={max(0, length-fade_out)}:d={fade_out}')
    before = None
    if args.mode == 'finalize':
        if not (-70 <= args.lufs <= -5 and -9 <= args.peak <= 0 and 1 <= args.lra <= 50):
            raise MediaError('Loudnorm supports I -70..-5, TP -9..0, LRA 1..50; target is outside these limits')
        # Measure the same trimmed, faded, padded signal used by pass two.
        chain += [f'apad=whole_dur={length}', f'atrim=duration={length}']
    with tempfile.TemporaryDirectory(prefix='.motion-audio-', dir=target.parent) as temp:
        temp = Path(temp)
        if args.mode == 'finalize':
            premix = temp / 'premix.wav'
            media.run('-v', 'error', '-i', source, '-map', '0:a:0', '-af', ','.join(chain),
                      '-ar', '48000', '-c:a', 'pcm_f32le', premix)
            before = media.loudness(premix, args.lufs, args.peak, args.lra)
            if before['integrated_lufs'] is None:
                raise MediaError('A silent signal cannot reach a finite LUFS target')
            values = before['raw']
            chain.append(f'loudnorm=I={args.lufs}:TP={args.peak}:LRA={args.lra}:'
                         f'measured_I={values["input_i"]}:measured_TP={values["input_tp"]}:'
                         f'measured_LRA={values["input_lra"]}:measured_thresh={values["input_thresh"]}:'
                         f'offset={values["target_offset"]}:linear=true:print_format=json')
        encoded = temp / ('encoded' + target.suffix)
        command = ['-v', 'error', '-i', source]
        if video and target.suffix.lower() in ('.mp4', '.mov', '.mkv'):
            command += ['-map', '0:v:0', '-c:v', 'copy']
        command += ['-map', '0:a:0', '-af', ','.join(chain), '-t', str(length), '-ar', '48000']
        if target.suffix.lower() == '.wav':
            command += ['-c:a', 'pcm_s24le']
        elif target.suffix.lower() == '.flac':
            command += ['-c:a', 'flac']
        elif target.suffix.lower() in ('.mp4', '.mov', '.m4a', '.mkv'):
            command += ['-c:a', 'aac', '-b:a', '192k']
        else:
            raise MediaError('Output must be WAV, FLAC, M4A, MP4, MOV, or MKV')
        media.run(*command, encoded)
        media.decode(encoded)
        after_meta = media.metadata(encoded)
        after = media.loudness(encoded)
        findings = []
        if abs(duration(after_meta) - length) > max(.05, 2048/48000):
            findings.append('Encoded duration differs from the requested duration')
        if args.mode == 'finalize':
            if after['integrated_lufs'] is None or abs(after['integrated_lufs'] - args.lufs) > args.lufs_tolerance:
                findings.append('Encoded integrated loudness misses the target')
            if after['true_peak_dbtp'] is None or after['true_peak_dbtp'] > args.peak + .05:
                findings.append('Encoded true peak exceeds the ceiling; lower the processing ceiling and retry once diagnosed')
        destination = target if not findings else target.with_name(target.stem + '.failed-' + temp.name[-8:] + target.suffix)
        # Same filesystem, atomic and no-clobber on Windows and POSIX.
        os.link(encoded, destination)
    return {'ok': not findings, 'source': str(source), 'source_sha256': digest(source),
            'output': str(destination), 'sha256': digest(destination), 'duration': length,
            'fades': {'in': fade_in, 'out': fade_out}, 'before': before, 'after': after,
            'findings': findings, 'measurement': 'whole final decoded first audio track; no listening claim'}


def verify(media, args):
    path = Path(args.input).resolve()
    meta = media.metadata(path, count=True)
    media.decode(path)
    native = composition(args.composition, args.composition_id) if args.composition else None
    findings, warnings = [], []
    video, sound = streams(meta, 'video'), streams(meta, 'audio')
    if len(video) != 1:
        findings.append('Expected exactly one video stream')
    if args.expect_audio == 'present' and len(sound) != 1:
        findings.append('Expected exactly one audio stream')
    if args.expect_audio == 'absent' and sound:
        findings.append('Expected no audio stream')
    tolerance = .05
    if video:
        v = video[0]
        fps = Fraction(v['avg_frame_rate'])
        tolerance = max(1 / float(fps), 2048 / int(sound[0].get('sample_rate', 48000))) if sound else 1 / float(fps)
        if native:
            if (v['width'], v['height']) != (native['width'], native['height']):
                findings.append('Dimensions differ from the native composition')
            if fps != Fraction(native['fps']):
                findings.append('Frame rate differs from the native composition')
            if int(v.get('nb_read_frames', -1)) != native['frames']:
                findings.append('Decoded frame count differs from the native composition')
            if abs(duration(meta, v) - native['duration']) > 1 / float(fps) + .001:
                findings.append('Video duration differs from the native composition')
        if sound:
            for a in sound:
                if abs(duration(meta, a) - duration(meta, v)) > tolerance + .001:
                    findings.append('Audio/video duration difference exceeds the codec-padding tolerance')
                if abs((number(a.get('start_time')) or 0) - (number(v.get('start_time')) or 0)) > tolerance + .001:
                    findings.append('Audio/video start difference exceeds the codec-padding tolerance')
        if v.get('color_space') != 'bt709' or v.get('color_transfer') != 'bt709' or v.get('color_primaries') != 'bt709':
            (findings if args.require_bt709 else warnings).append('Rec.709 color tags are missing or inconsistent; inspect the conversion')
    measured = media.loudness(path) if sound else None
    if measured:
        if measured['integrated_lufs'] is None:
            (warnings if args.allow_silence else findings).append('Audio is silent or has no measurable integrated loudness')
        elif args.lufs is not None and abs(measured['integrated_lufs'] - args.lufs) > args.lufs_tolerance:
            findings.append('Final loudness is outside the selected profile')
        if measured['true_peak_dbtp'] is not None and measured['true_peak_dbtp'] > args.peak + .05:
            findings.append('Final true peak exceeds the selected ceiling')
    sha = digest(path)
    sheet = None
    if args.contact_index:
        sheet = json.loads(Path(args.contact_index).read_text(encoding='utf-8'))
        count = int(video[0].get('nb_read_frames', -1)) if video else -1
        step = sheet.get('coverage', {}).get('step_frames', 0)
        expected = list(range(0, count, step)) if step > 0 and count > 0 else []
        if expected and expected[-1] != count - 1:
            expected.append(count - 1)
        if sheet.get('sha256') != sha or [s['frame'] for s in sheet.get('samples', [])] != expected or not expected:
            findings.append('Contact sheet does not match this file and the complete sampling schedule')
        pages, samples = sheet.get('pages', []), sheet.get('samples', [])
        if (not pages or sum(p.get('samples', 0) for p in pages) != len(samples)
                or any(s.get('page') not in range(1, len(pages) + 1) for s in samples)):
            findings.append('Contact page index does not cover every declared sample')
        for page_number, page in enumerate(pages, 1):
            slots = [s.get('slot') for s in samples if s.get('page') == page_number]
            if slots != list(range(page.get('samples', 0))):
                findings.append(f'Contact page {page_number} has missing or duplicated slots')
            if not (Path(args.contact_index).resolve().parent / page['path']).is_file():
                findings.append(f'Missing contact sheet page: {page["path"]}')
    return {'ok': not findings, 'path': str(path), 'sha256': sha, 'composition': native,
            'metadata': meta, 'loudness': measured, 'av_tolerance_seconds': tolerance,
            'findings': findings, 'warnings': warnings,
            'coverage': {'decode': 'all audio and video streams, full duration',
                         'frame_count': 'decoded first video stream',
                         'loudness': 'full first audio stream' if sound else 'not applicable',
                         'contact_sheet': 'complete declared sample schedule' if sheet else 'not supplied',
                         'runtime_layout_seek': 'requires engine and browser evidence',
                         'creative_and_listening': 'requires perceptual review'}}


def flash(media, args):
    """Photosensitivity pre-screen: general and saturated-red flash pairs per grid cell, sliding 1 s window.

    Screening only. Luminance is linearised before cell averaging; this is not an independent flash assessment.
    """
    source = Path(args.input).resolve()
    meta = media.metadata(source)
    video = streams(meta, 'video')
    if not video:
        raise MediaError('No video stream')
    rate = Fraction(video[0].get('avg_frame_rate') or video[0].get('r_frame_rate') or '0')
    if rate <= 0:
        raise MediaError('Video has no usable frame rate')
    fps = float(rate)
    window = max(1, round(fps))
    # About 576 near-square cells whatever the aspect ratio (32x18 at 16:9, 18x32 at 9:16, 24x24 square).
    width, height = int(video[0]['width']), int(video[0]['height'])
    rows = max(1, round(math.sqrt(576 * height / width)))
    cols = max(1, round(576 / rows))
    cells = cols * rows
    chain = (f'scale={cols * 10}:{rows * 10}:flags=area,format=rgb24,'
             'setparams=color_primaries=bt709:color_trc=iec61966-2-1:colorspace=gbr:range=pc,'
             f'zscale=t=linear:npl=100,format=gbrpf32le,scale={cols}:{rows}:flags=area')
    size = cells * 3 * 4
    plane = struct.Struct(f'<{cells}f')

    def tracker():
        return {'lo': None, 'hi': None, 'dir': 0, 'transitions': 0, 'onsets': deque()}

    general = [tracker() for _ in range(cells)]
    red = [{'state': None, 'transitions': 0, 'onsets': deque()} for _ in range(cells)]
    worst = {'general': (0.0, -1), 'red': (0.0, -1)}
    spans = {'general': [], 'red': []}
    peak_rate = 0
    frame = 0
    with tempfile.TemporaryFile() as error_log:
        proc = subprocess.Popen([media.ffmpeg, '-hide_banner', '-nostdin', '-v', 'error', '-i', str(source),
                                 '-map', '0:v:0', '-vf', chain, '-f', 'rawvideo', '-pix_fmt', 'gbrpf32le', '-'],
                                stdout=subprocess.PIPE, stderr=error_log)
        timed_out = threading.Event()

        def expire():
            if proc.poll() is None:
                timed_out.set()
                proc.kill()

        watchdog = threading.Timer(media.timeout, expire)
        watchdog.daemon = True
        watchdog.start()
        try:
            while True:
                chunk = proc.stdout.read(size)
                if len(chunk) < size:
                    break
                g, b, r = (plane.unpack_from(chunk, i * cells * 4) for i in range(3))
                hot = {'general': 0, 'red': 0}
                for c in range(cells):
                    lum = 0.2126 * r[c] + 0.7152 * g[c] + 0.0722 * b[c]
                    t = general[c]
                    if t['lo'] is None:
                        t['lo'] = t['hi'] = lum
                    t['lo'], t['hi'] = min(t['lo'], lum), max(t['hi'], lum)
                    rise = lum - t['lo'] >= 0.1 and t['lo'] < 0.8 and t['dir'] != 1
                    fall = t['hi'] - lum >= 0.1 and lum < 0.8 and t['dir'] != -1
                    if rise or fall:
                        if t['transitions'] % 2 == 0:
                            t['onsets'].append(frame)
                        t['transitions'] += 1
                        t['dir'] = 1 if rise else -1
                        t['lo'] = t['hi'] = lum
                    total = r[c] + g[c] + b[c]
                    state = total > 0.02 and r[c] / total >= 0.8
                    q = red[c]
                    if q['state'] is not None and state != q['state']:
                        if q['transitions'] % 2 == 0:
                            q['onsets'].append(frame)
                        q['transitions'] += 1
                    q['state'] = state
                    for kind, item in (('general', t), ('red', q)):
                        while item['onsets'] and item['onsets'][0] <= frame - window:
                            item['onsets'].popleft()
                        if len(item['onsets']) > 3:
                            hot[kind] += 1
                    peak_rate = max(peak_rate, len(t['onsets']))
                for kind in ('general', 'red'):
                    share = hot[kind] / cells
                    if share > worst[kind][0]:
                        worst[kind] = (share, frame)
                    if share > args.area:
                        if spans[kind] and spans[kind][-1]['to'] == frame - 1:
                            spans[kind][-1].update(to=frame, share=max(spans[kind][-1]['share'], round(share, 4)))
                        else:
                            spans[kind].append({'from': frame, 'to': frame, 'share': round(share, 4)})
                frame += 1
            returncode = proc.wait()
        finally:
            watchdog.cancel()
            watchdog.join()
            if proc.poll() is None:
                proc.kill()
            proc.wait()
            proc.stdout.close()
        if timed_out.is_set():
            raise MediaError(f'Flash analysis timed out after {media.timeout:g} seconds')
        error_log.seek(0, os.SEEK_END)
        error_log.seek(max(0, error_log.tell() - 2000))
        stderr = error_log.read().decode('utf-8', 'replace')
    if returncode != 0 or not frame:
        raise MediaError(f'Flash analysis decode failed: {stderr[-2000:]}')
    for kind in spans:
        for span in spans[kind]:
            span.update(from_seconds=round(span['from'] / fps, 3), to_seconds=round(span['to'] / fps, 3))
    return {'ok': not spans['general'] and not spans['red'], 'source': str(source), 'sha256': digest(source),
            'fps': f'{rate.numerator}/{rate.denominator}', 'frames': frame, 'grid': f'{cols}x{rows}',
            'area_threshold': args.area,
            'max_flashes_per_second_in_a_cell': peak_rate,
            'worst_area_over_3_per_second': {k: {'share': round(v[0], 4), 'frame': v[1]} for k, v in worst.items()},
            'violations': spans,
            'coverage': {'method': f'linear-light {cols}x{rows} grid, pairs of >=0.1 relative-luminance changes with the darker state <0.8; red = R/(R+G+B) >= 0.8 transitions',
                         'limits': 'screening only: no 10-degree visual-field model, no chromaticity delta for red, no spatial-pattern check',
                         'certify_with': 'Independent assessment using the destination required method; local pre-screen is not certification'}}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument('--report', help='Write the same JSON report to this explicit path')
    common.add_argument('--ffmpeg', default='ffmpeg')
    common.add_argument('--ffprobe', default='ffprobe')
    common.add_argument('--timeout', type=float, default=300, help='Per child-process timeout in seconds')
    commands = parser.add_subparsers(dest='command', required=True)
    p = commands.add_parser('probe', parents=[common])
    p.add_argument('inputs', nargs='+')
    p.add_argument('--require-audio', action='store_true')
    p.add_argument('--require-video', action='store_true')
    p.add_argument('--require-audible', action='store_true')
    p.add_argument('--silence-floor', type=float, default=-60)
    p = commands.add_parser('contact-sheet', parents=[common])
    p.add_argument('input')
    p.add_argument('--output', required=True, help='New directory for paginated sheets and index.json')
    p.add_argument('--interval', type=float, default=1)
    p.add_argument('--columns', type=int, default=4)
    p.add_argument('--rows', type=int, default=3)
    p.add_argument('--width', type=int, default=320)
    p = commands.add_parser('audio', parents=[common])
    p.add_argument('input')
    p.add_argument('--output', required=True)
    p.add_argument('--mode', choices=['prepare', 'finalize'], default='prepare')
    p.add_argument('--fade-in', type=float, default=0)
    p.add_argument('--fade-out', type=float, default=0)
    p.add_argument('--gain-db', type=float, default=0)
    p.add_argument('--lufs', type=float, default=-16)
    p.add_argument('--lra', type=float, default=11)
    p.add_argument('--peak', type=float, default=-1)
    p.add_argument('--lufs-tolerance', type=float, default=1)
    p.add_argument('--composition')
    p.add_argument('--composition-id')
    p = commands.add_parser('verify', parents=[common])
    p.add_argument('input')
    p.add_argument('--composition')
    p.add_argument('--composition-id')
    p.add_argument('--expect-audio', choices=['present', 'absent', 'any'], default='present')
    p.add_argument('--allow-silence', action='store_true')
    p.add_argument('--lufs', type=float)
    p.add_argument('--lufs-tolerance', type=float, default=1)
    p.add_argument('--peak', type=float, default=-1)
    p.add_argument('--require-bt709', action='store_true')
    p.add_argument('--contact-index')
    p = commands.add_parser('flash', parents=[common])
    p.add_argument('input')
    p.add_argument('--area', type=float, default=0.25,
                   help='Screen fraction threshold for this grid pre-screen; not a WCAG or broadcast assessment')
    args = parser.parse_args(argv)
    try:
        if any(isinstance(value, float) and not math.isfinite(value) for value in vars(args).values()):
            raise MediaError('Numeric options must be finite')
        if args.timeout <= 0:
            raise MediaError('Timeout must be positive')
        if getattr(args, 'lufs_tolerance', 0) < 0:
            raise MediaError('Loudness tolerance cannot be negative')
        media = Media(args.ffmpeg, args.ffprobe, args.timeout)
        result = {'operation': args.command, **{'probe': probe, 'contact-sheet': contact_sheet,
                  'audio': audio, 'verify': verify, 'flash': flash}[args.command](media, args)}
    except (MediaError, OSError, ValueError, KeyError, ZeroDivisionError) as error:
        result = {'ok': False, 'operation': args.command, 'error': str(error)}
    encoded = json.dumps(result, indent=2, ensure_ascii=False, allow_nan=False)
    if args.report:
        try:
            report_path = output_path(args.report, getattr(args, 'inputs', [getattr(args, 'input', '')]))
            report_path.write_text(encoded + '\n', encoding='utf-8')
        except (MediaError, OSError) as error:
            print(json.dumps({'ok': False, 'error': str(error), 'result': result}, ensure_ascii=False))
            return 2
    print(encoded)
    return 0 if result['ok'] else 2


if __name__ == '__main__':
    sys.exit(main())
