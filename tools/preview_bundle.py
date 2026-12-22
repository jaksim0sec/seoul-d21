"""아파트 검수 페이지를 혼자 도는 폴더로 묶는다: python tools/preview_bundle.py 출력폴더"""
import gzip, json, os, shutil, sys
out = sys.argv[1]; A = 'assets/game/'
USED = {'flat', 'brick', 'tile', 'plaster', 'concrete', 'asphalt', 'block', 'granite', 'wood', 'metal', 'paint', 'interior', 'soil', 'ctxfacade'}
shutil.rmtree(out, ignore_errors=True)
for f in ['web/vendor/babylon.js', 'web/world/World.js', 'web/world/apartment/Apartment.js', 'web/world/apartment/Paint.js', 'web/world/apartment/Shape.js', 'web/world/apartment/Grounds.js', 'web/world/apartment/Interior.js', 'web/world/apartment/HomeTextures.js', 'web/motion/vehicles/Vehicle.js', 'preview/apartment.js']:
    os.makedirs(os.path.dirname(f'{out}/{f}'), exist_ok=True); shutil.copy(f, f'{out}/{f}')
man = json.load(open(A + 'manifest.json'))['assets']
raw = gzip.decompress(b''.join(open(p, 'rb').read() for p in man['patterns'])); meta = json.load(open(A + 'world/patterns.json')); size = meta['size']; at = 0; keep = []; data = b''
for p in meta['patterns']:
    n = (p.get('size') or size) ** 2 * 8
    if p['name'] in USED: keep.append(p); data += raw[at:at + n]
    at += n
os.makedirs(out + '/data'); open(out + '/data/patterns.bin', 'wb').write(gzip.compress(data, 9))
city = json.load(open(A + 'world/ikseon.json'))
json.dump({'materials': city['materials'], 'lighting': city['lighting']}, open(out + '/data/ikseon.json', 'w'), ensure_ascii=False)
json.dump({**meta, 'patterns': keep}, open(out + '/data/patterns.json', 'w'))
open(out + '/preview/source.js', 'w').write("""// 묶음판: 아파트에 쓰는 재질만 담은 data/ 를 읽는다
const get = p => fetch(new URL('../data/' + p, import.meta.url)).then(r => { if (!r.ok) throw Error(p + ' ' + r.status); return r; });
export const json = n => get(n).then(r => r.json());
export const bin = async () => new Response((await get('patterns.bin')).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
""")
open(out + '/index.html', 'w').write(open('preview/apartment.html').read().replace('../web/', './web/').replace('./apartment.js', './preview/apartment.js'))
