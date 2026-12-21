"""Build the offline Ikseon demo with Python 3."""
import base64
import hashlib
import json
from pathlib import Path

root = Path(__file__).resolve().parent
manifest = json.loads((root / 'assets/game/manifest.json').read_bytes())
html = b''.join(path.read_bytes() for path in sorted((root / 'src').glob('*.in')))
for name, paths in manifest['assets'].items():
    data = b''.join((root / path).read_bytes() for path in paths)
    html = html.replace(f'@@{name}@@'.encode(), base64.b64encode(data))
if hashlib.sha256(html).hexdigest() != manifest['sha256']:
    raise SystemExit('Unexpected build hash. Check source and asset parts.')
output = root / 'SEOUL-D21-city-v15.html'
output.write_bytes(html)
print(output)
