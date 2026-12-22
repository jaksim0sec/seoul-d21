"""위치별 가시 물체 표를 굽는다 → assets/game/world/visibility.bin / visibility.json

물체 = 건물(필지) + 가로 시설 32m 조각 + 주차 차량 자리. 맵이나 street.json 이 바뀌면 다시 실행한다.
  python tools/bake/street.py && python tools/bake/pvs.py
"""
import json, os, subprocess, sys, tempfile, time
import numpy as np
from world import load, geo

CELL, X0, Z0, NX, NZ = 4, -116, -116, 56, 57
LAYERS = [2.6, 5.2, 9.0]              # 카메라 높이 상한
HEIGHTS = [1.6, 2.6, 5.2, 9.0]        # 표본 높이. 층 k = 높이 k, k+1 의 합집합
CHUNK = 32
raw, data, ents = load()
mats = data['materials']; street = json.load(open('assets/game/world/street.json'))
parent = {e['id']: e for e in ents}
def lot(e):
    while e and e['kind'] != 'building': e = parent.get(e.get('parentId'))
    return e and e['id']
names = [e['id'] for e in ents if e['kind'] == 'building']; index = {n: k for k, n in enumerate(names)}
nb = len(names); meshes, tris = [], []
def push(obj, flags, t):
    if len(t): meshes.append((obj, sum(map(len, tris)), len(t), flags, t.reshape(-1, 3).min(0), t.reshape(-1, 3).max(0))); tris.append(t.astype('<f4'))
ground = []
for e in ents:
    if e['motion'] != 'static': continue
    if e['rotation'] != [0, 0, 0, 1]: raise SystemExit('회전된 정적 엔티티 미지원: ' + e['id'])
    L = lot(e); o = np.array(e['worldOrigin'])
    for g in e['geometry']:
        m = mats[g['material']]; v, i = geo(raw, g)
        t = (v[:, :3] + o)[i]
        solid = m.get('alpha', 1) > .999
        if L: push(index[L], 3 if g.get('detail') else 0 if solid else 2, t)
        elif e['kind'] in ('streetscape', 'street-detail'):
            if e['kind'] == 'street-detail':
                keep = np.ones(len(t), bool); r = street['skip'].get(m['id'], [])
                for s, n in zip(r[::2], r[1::2]): keep[s:s + n] = False
                t = t[keep]
            ground.append(t)
t = np.concatenate(ground); c = np.floor(t.mean(1)[:, [0, 2]] / CHUNK).astype(int)
keys, inv = np.unique(c, axis=0, return_inverse=True); inv = inv.ravel()
for k in range(len(keys)):
    names.append(f'street/{keys[k][0]}:{keys[k][1]}'); push(len(names) - 1, 2, t[inv == k])
B = np.array([[x, y, z] for x in (-1, 1) for y in (0, 1) for z in (-1, 1)], float)
Q = np.array([[0,1,3],[0,3,2],[4,5,7],[4,7,6],[0,1,5],[0,5,4],[2,3,7],[2,7,6],[0,2,6],[0,6,4],[1,3,7],[1,7,5]])
car0 = len(names)
for k, (kind, x, z, yaw, _) in enumerate(street['cars']):
    s = np.array([.92, 1.5, 2.45] if kind == 'sedan' else [.9, 2.0, 2.55]); p = B * s
    if abs(np.sin(yaw)) > .5: p = p[:, [2, 1, 0]]
    names.append(f'car/{k}'); push(len(names) - 1, 2, (p + [x, 0, z])[Q])
T = np.concatenate(tris)
P = np.array([[X0 + (i * CELL) / 2, h, Z0 + (j * CELL) / 2] for h in HEIGHTS for j in range(NZ * 2 + 1) for i in range(NX * 2 + 1)], '<f4')
print('objects', len(names), 'tris', len(T), 'views', len(P), flush=True)
md = np.zeros(len(meshes), dtype=[('a', '<i4', 4), ('b', '<f4', 6)])
for k, (o, f, n, fl, lo, hi) in enumerate(meshes): md[k] = ((o, f, n, fl), (*lo, *hi))
d = tempfile.mkdtemp(); here = os.path.dirname(os.path.abspath(__file__))
with open(d + '/in.bin', 'wb') as f:
    f.write(np.array([len(meshes), len(T), len(names), len(P)], '<i4').tobytes()); f.write(md.tobytes()); f.write(T.tobytes()); f.write(P.tobytes())
subprocess.check_call(['gcc', '-O3', '-march=native', '-ffast-math', '-w', here + '/pvs.c', '-o', d + '/pvs', '-lm'])
if '--probe' in sys.argv:
    t0 = time.time(); s = len(P) // 8; subprocess.check_call([d + '/pvs', d + '/in.bin', d + '/o', str(s), str(s + 60)]); print('ms/view', (time.time() - t0) / 60 * 1000); sys.exit()
cpu = os.cpu_count() or 2; cut = np.linspace(0, len(P), cpu * 8 + 1).astype(int); jobs = list(range(cpu * 8)); run = []
while jobs or run:
    while jobs and len(run) < cpu:
        k = jobs.pop(0); run.append(subprocess.Popen([d + '/pvs', d + '/in.bin', f'{d}/o{k}', str(cut[k]), str(cut[k + 1])]))
    run = [r for r in run if r.poll() is None]; time.sleep(.2)
st = (len(names) + 7) // 8
V = np.concatenate([np.fromfile(f'{d}/o{k}', 'u1').reshape(-1, st) for k in range(cpu * 8)]).reshape(len(HEIGHTS), NZ * 2 + 1, NX * 2 + 1, st)
out = np.zeros((len(LAYERS), NZ, NX, st), 'u1')
for l in range(len(LAYERS)):
    for dj in range(3):
        for di in range(3):
            for h in (l, l + 1): out[l] |= V[h, dj:dj + 2 * NZ - 1:2, di:di + 2 * NX - 1:2]
out.tofile('assets/game/world/visibility.bin')
json.dump(dict(cell=CELL, origin=[X0, Z0], size=[NX, NZ], layers=LAYERS, stride=st, chunk=CHUNK, objects=names), open('assets/game/world/visibility.json', 'w'), separators=(',', ':'))
b = np.unpackbits(out, axis=-1, bitorder='little')
print('평균 가시 건물', [round(float(b[l, ..., :nb].sum(-1).mean()), 1) for l in range(3)], '/', nb, ' 차', round(float(b[0, ..., car0:len(names)].sum(-1).mean()), 1), '/', len(names) - car0)
