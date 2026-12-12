"""Direct regressions for media.py. Needs FFmpeg/FFprobe; uses owned temporary media."""
import concurrent.futures
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

SCRIPT = Path(__file__).resolve().parents[1] / 'scripts' / 'media.py'
spec = importlib.util.spec_from_file_location('motion_media', SCRIPT)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class MediaContracts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.owner = tempfile.TemporaryDirectory(prefix='motion media ñ ')
        cls.root = Path(cls.owner.name)
        cls.media = module.Media()
        cls.short = cls.root / 'efecto á 50ms.wav'
        cls.tone = cls.root / 'tone.wav'
        cls.silence = cls.root / 'silence.wav'
        cls.video = cls.root / 'forty seconds.mp4'
        cls.broken = cls.root / 'corrupt.mp4'
        cls.broken.write_bytes(b'not a media file')
        for path, source in ((cls.short, 'sine=frequency=440:duration=0.05:sample_rate=48000'),
                             (cls.tone, 'sine=frequency=220:duration=2:sample_rate=48000'),
                             (cls.silence, 'anullsrc=r=48000:cl=stereo:d=2')):
            cls.media.run('-v', 'error', '-f', 'lavfi', '-i', source, path)
        cls.media.run('-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=160x90:r=5:d=30',
                      '-f', 'lavfi', '-i', 'color=c=red:s=160x90:r=5:d=10', '-filter_complex',
                      '[0:v][1:v]concat=n=2:v=1:a=0[v]', '-map', '[v]', '-c:v', 'libx264', cls.video)
        cls.originals = {str(p): module.digest(p) for p in (cls.short, cls.tone, cls.silence, cls.video, cls.broken)}

    @classmethod
    def tearDownClass(cls):
        for path, sha in cls.originals.items():
            assert module.digest(path) == sha, f'Original changed: {path}'
        cls.owner.cleanup()

    def run_cli(self, *args, ok=True):
        completed = subprocess.run([sys.executable, str(SCRIPT), *map(str, args)],
                                   cwd=self.root, capture_output=True, encoding='utf-8', timeout=180)
        self.assertEqual(completed.returncode, 0 if ok else 2, completed.stderr + completed.stdout[-2500:])
        return json.loads(completed.stdout)

    def test_classifies_missing_corrupt_silent_and_no_audio(self):
        result = self.run_cli('probe', self.root / 'missing.wav', self.broken, self.silence, self.video, ok=False)
        self.assertEqual([f['classification'] for f in result['files']], ['missing', 'corrupt', 'silent', 'no_audio'])
        self.run_cli('probe', self.video, '--require-audio', ok=False)
        self.run_cli('probe', self.silence, '--require-audible', ok=False)

    def test_complete_paginated_schedule_includes_final_frame(self):
        output = self.root / 'sheet ñ'
        result = self.run_cli('contact-sheet', self.video, '--output', output, '--interval', 1, '--width', 160)
        self.assertEqual(result['samples'][-1]['frame'], 199)
        self.assertEqual(len(result['samples']), 41)
        self.assertEqual(len(result['pages']), 4)
        self.assertTrue(all((output / p['path']).is_file() for p in result['pages']))
        # Sample the final page's red scene: the old helper silently stopped at 30 s.
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(output / 'page-004.png'),
                              '-vf', 'crop=100:50:20:20', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                             capture_output=True, check=True).stdout
        self.assertGreater(sum(raw[0::3]) / len(raw[0::3]), 180)
        self.assertLess(sum(raw[1::3]) / len(raw[1::3]), 30)
        self.run_cli('verify', self.video, '--expect-audio', 'absent', '--contact-index', output / 'index.json')
        # A truncated page manifest must not retain a complete-coverage claim.
        index = json.loads((output / 'index.json').read_text(encoding='utf-8'))
        index['pages'].pop()
        (output / 'incomplete.json').write_text(json.dumps(index), encoding='utf-8')
        failed = self.run_cli('verify', self.video, '--expect-audio', 'absent',
                              '--contact-index', output / 'incomplete.json', ok=False)
        self.assertIn('Contact page index does not cover every declared sample', failed['findings'])

    def test_short_fades_are_bounded_and_parallel_runs_are_independent(self):
        def prepare(i):
            return self.run_cli('audio', self.short, '--output', self.root / f'fade {i}.wav',
                                '--fade-in', .15, '--fade-out', .15)
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(prepare, (1, 2)))
        for result in results:
            self.assertAlmostEqual(result['duration'], .05, places=4)
            self.assertLessEqual(sum(result['fades'].values()), .050001)
            self.assertTrue(Path(result['output']).is_file())
        self.assertFalse(list(self.root.glob('.motion-audio-*')))

    def test_final_audio_does_not_extend_short_or_long_video(self):
        for seconds in (2, 40):
            mixed = self.root / f'mix-{seconds}.mp4'
            self.media.run('-v', 'error', '-f', 'lavfi', '-i', f'color=s=160x90:r=5:d={seconds}',
                           '-stream_loop', '-1', '-i', self.tone, '-t', seconds,
                           '-c:v', 'libx264', '-c:a', 'aac', mixed)
            result = self.run_cli('audio', mixed, '--mode', 'finalize', '--output', self.root / f'final-{seconds}.mp4')
            meta = self.media.metadata(result['output'])
            self.assertLess(abs(module.duration(meta) - seconds), .05)
            self.run_cli('verify', result['output'], '--lufs', -16)
            if seconds == 2:
                native = self.root / 'longer-than-render.html'
                native.write_text('<div data-composition-id="x" data-width="160" data-height="90" '
                                  'data-duration="3" data-fps="5"></div>', encoding='utf-8')
                failed = self.run_cli('audio', mixed, '--mode', 'finalize', '--composition', native,
                                      '--output', self.root / 'mismatched.mp4', ok=False)
                self.assertIn('repair the render', failed['error'])
                self.assertFalse((self.root / 'mismatched.mp4').exists())

    def test_overlapping_effects_and_encoded_peak_are_checked(self):
        overlap = self.root / 'overlap.wav'
        self.media.run('-v', 'error', '-i', self.tone, '-i', self.tone, '-filter_complex',
                       '[0:a][1:a]amix=inputs=2:normalize=0,volume=12dB[a]', '-map', '[a]', overlap)
        result = self.run_cli('audio', overlap, '--mode', 'finalize', '--peak', -2,
                              '--output', self.root / 'overlap.m4a')
        self.assertLessEqual(result['after']['true_peak_dbtp'], -1.95)
        self.assertLessEqual(abs(result['after']['integrated_lufs'] + 16), 1)
        self.run_cli('audio', self.tone, '--mode', 'finalize', '--lufs', 3,
                     '--output', self.root / 'impossible.m4a', ok=False)
        self.assertFalse((self.root / 'impossible.m4a').exists())
        self.run_cli('audio', self.tone, '--mode', 'finalize', '--lufs', 'nan',
                     '--output', self.root / 'nonfinite.m4a', ok=False)
        self.run_cli('audio', self.silence, '--mode', 'finalize', '--output', self.root / 'silent-final.m4a', ok=False)

    def test_flash_prescreen_separates_strobe_rates(self):
        # Full-frame black/white swaps: every 5 frames at 60 fps = 6 flashes/s (fails); every 20 frames = 1.5/s (passes).
        for period, ok in ((10, False), (40, True)):
            clip = self.root / f'strobe-{period}.mp4'
            self.media.run('-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=320x180:r=60:d=2', '-vf',
                           f"geq=lum='if(lt(mod(N\\,{period})\\,{period // 2})\\,235\\,16)':cb=128:cr=128,format=yuv420p,"
                           'setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv',
                           '-c:v', 'libx264', clip)
            result = self.run_cli('flash', clip, ok=ok)
            self.assertEqual(bool(result['violations']['general']), not ok)
            self.assertEqual(result['max_flashes_per_second_in_a_cell'] > 3, not ok)

    def test_native_contract_and_source_protection(self):
        composition = self.root / 'composition.html'
        composition.write_text('<div data-composition-id="x" data-width="160" data-height="90" '
                               'data-duration="40" data-fps="5"></div>', encoding='utf-8')
        self.run_cli('verify', self.video, '--composition', composition, '--expect-audio', 'absent')
        composition.write_text(composition.read_text().replace('data-duration="40"', 'data-duration="39"'))
        result = self.run_cli('verify', self.video, '--composition', composition, '--expect-audio', 'absent', ok=False)
        self.assertIn('Decoded frame count differs from the native composition', result['findings'])
        self.run_cli('audio', self.tone, '--output', self.tone, ok=False)
        self.run_cli('audio', self.tone, '--output', self.silence, ok=False)


class FlashTimeout(unittest.TestCase):
    def test_stream_timeout_reports_failure_and_reaps_owned_child(self):
        real_popen = subprocess.Popen
        children = []
        output = io.StringIO()

        def decoder(_argv, **kwargs):
            child = real_popen([sys.executable, '-c', 'import time; time.sleep(3)'], **kwargs)
            children.append(child)
            return child

        metadata = {'streams': [{'codec_type': 'video', 'width': 320, 'height': 180,
                                 'avg_frame_rate': '60/1'}]}
        try:
            with mock.patch.object(module.Media, 'metadata', return_value=metadata), \
                 mock.patch.object(module.subprocess, 'Popen', side_effect=decoder), \
                 mock.patch('sys.stdout', output):
                code = module.main(['flash', str(SCRIPT), '--timeout', '0.05'])
            self.assertEqual(code, 2)
            self.assertIn('Flash analysis timed out', json.loads(output.getvalue())['error'])
            self.assertEqual(len(children), 1)
            self.assertIsNotNone(children[0].returncode)
        finally:
            for child in children:
                if child.poll() is None:
                    child.kill()
                child.wait(timeout=3)


if __name__ == '__main__':
    unittest.main(verbosity=2)
