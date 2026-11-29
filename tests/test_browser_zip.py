"""The browser ZIP writer (Z.zipBlob in web/common.js) must produce archives standard tools read correctly."""
import io
import json
from pathlib import Path
import shutil
import subprocess
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]

SCRIPT = r'''
const fs = require('fs');
global.window = {};
new Function(fs.readFileSync(process.argv[1] + '/web/common.js', 'utf8'))();
const files = JSON.parse(process.argv[2]);
files.push({ path: 'bin.dat', content: new Uint8Array([0, 255, 1, 254]) });
window.Z.zipBlob(files, new Date(2026, 10, 29, 9, 30, 12)).arrayBuffer().then(buf => process.stdout.write(Buffer.from(buf).toString('base64')));
'''


@unittest.skipUnless(shutil.which('node'), 'node is required for browser contract tests')
class BrowserZipTests(unittest.TestCase):
    def build(self, files):
        out = subprocess.run(['node', '-e', SCRIPT, str(ROOT), json.dumps(files, ensure_ascii=False)],
                             check=True, capture_output=True, text=True).stdout
        import base64
        return zipfile.ZipFile(io.BytesIO(base64.b64decode(out)))

    def test_round_trip_with_utf8_names(self):
        files = [
            {'path': '使用说明.txt', 'content': '融侨学迹\n第二行'},
            {'path': '01班/01班_张三_个人学业诊断卡.html', 'content': '<p>张三 · 数学 120</p>' * 50},
            {'path': '02班/02班_李四_个人学业诊断卡.html', 'content': ''},
        ]
        archive = self.build(files)
        self.assertIsNone(archive.testzip(), 'CRC mismatch')
        self.assertEqual(archive.namelist(), [f['path'] for f in files] + ['bin.dat'])
        for f in files:
            self.assertEqual(archive.read(f['path']).decode('utf-8'), f['content'])
        self.assertEqual(archive.read('bin.dat'), bytes([0, 255, 1, 254]))
        self.assertTrue(all(info.flag_bits & 0x800 for info in archive.infolist()), 'UTF-8 name flag')
        self.assertEqual(archive.getinfo('使用说明.txt').date_time, (2026, 11, 29, 9, 30, 12))


if __name__ == '__main__':
    unittest.main()
