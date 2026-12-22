"""가로 메시에서 모형 차량과 시설물을 뽑아 assets/game/world/street.json 을 만든다.

cars: 실제 차량으로 바꿀 자리 [차종, x, z, yaw, 색]
skip: 렌더에서 뺄 모형 차량 삼각형 {재질: [시작, 개수, ...]}
props: 충돌 상자 [중심 xyz, 크기 xyz]
"""
import json, collections
import numpy as np
from world import load, geo, components

raw, data, ents = load()
mats = [m['id'] for m in data['materials']]
albedo = {m['id']: m['albedo'] for m in data['materials']}
by = {e['kind']: e for e in ents if e['kind'] in ('street-detail', 'streetscape')}

parts = []
for g in by['street-detail']['geometry']:
    v, i = geo(raw, g)
    for tri, lo, hi in components(v, i):
        parts.append([mats[g['material']], tri, lo, hi, (lo + hi) / 2])
tires = [p for p in parts if p[0] == 'tire']
assert len(tires) % 4 == 0
cen = np.array([p[4] for p in parts])
skip = collections.defaultdict(list)
used = np.zeros(len(parts), bool)
cars, sizes = [], []
for k in range(0, len(tires), 4):
    T = np.array([t[4] for t in tires[k:k + 4]])
    span = np.ptp(T, axis=0)
    ax = 0 if span[0] > span[2] else 2
    cr = 2 - ax
    assert 1.8 < span[ax] < 4.5 and 1.2 < span[cr] < 2.0, span
    mid = (T.min(0) + T.max(0)) / 2
    r = float(tires[k][3][1] - tires[k][2][1]) / 2
    m = (~used) & (abs(cen[:, cr] - mid[cr]) < 1.35) & (abs(cen[:, ax] - mid[ax]) < 3.1) & (cen[:, 1] < 2.4)
    ids = [q for q in np.flatnonzero(m) if parts[q][0] != 'granite_panel' and parts[q][3][1] < 2.6]
    # 앞뒤로 바싹 붙은 옆 차 부품을 가져오지 않게: 가장 가까운 차축 중심 기준
    allmid = [np.array([t[4] for t in tires[j:j + 4]]).mean(0) for j in range(0, len(tires), 4)]
    ids = [q for q in ids if min(range(len(allmid)), key=lambda j: np.hypot(*(allmid[j] - cen[q])[[0, 2]])) == k // 4]
    names = collections.Counter()
    for q in ids:
        used[q] = True
        n = parts[q][0]
        skip[n].append(parts[q][1])
        if n.startswith('car_') and n != 'car_glass' and not (n == 'car_silver' and np.ptp(np.array(parts[q][2:4]), axis=0)[1] < .5 and parts[q][3][1] < .7):
            names[n] += float(np.prod(np.maximum(.02, parts[q][3] - parts[q][2])))
        elif n in ('truck_blue',):
            names[n] += 99
    tail = [cen[q][ax] - mid[ax] for q in ids if parts[q][0] == 'sign_red']
    # 승용차는 후미등, 후미등이 없는 화물차는 캡 유리로 앞뒤를 정한다
    glass = [cen[q][ax] - mid[ax] for q in ids if parts[q][0] == 'car_glass']
    assert tail or glass, k
    fwd = -np.sign(np.mean(tail)) if tail else np.sign(np.mean(glass))
    yaw = (np.pi / 2 * fwd) if ax == 0 else (0 if fwd > 0 else np.pi)
    lo = np.min([parts[q][2] for q in ids], 0); hi = np.max([parts[q][3] for q in ids], 0)
    has = {parts[q][0] for q in ids}
    kind = 'bongo' if has & {'truck_blue', 'tarp_blue'} or (hi - lo)[1] > 1.85 or 'metal_panel' in has else 'sedan'
    col = names.most_common(1)[0][0]
    c = (lo + hi) / 2
    cars.append([kind, round(float(c[0]), 3), round(float(c[2]), 3), round(float(yaw), 4), col])
    sizes.append(((hi - lo).round(2).tolist(), kind))

ranges = {}
for n, tris in skip.items():
    t = np.unique(np.concatenate(tris))
    cut = np.flatnonzero(np.diff(t) > 1) + 1
    ranges[n] = [int(x) for s in np.split(t, cut) for x in (s[0], len(s))]
left = collections.Counter(parts[q][0] for q in np.flatnonzero(~used))
print('cars', len(cars), collections.Counter(c[0] for c in cars), collections.Counter(c[4] for c in cars))
print('left', dict(left)); print('sizes', sizes[:4], sizes[-4:])

# 시설물: 바닥 근처에서 시작해 무릎 높이를 넘는 성분만 상자로
props = []
def add(lo, hi):
    lo = lo.copy(); hi = hi.copy()
    if lo[1] > .6 or hi[1] - lo[1] < .3: return
    size = hi - lo
    if max(size[0], size[2]) > 6: return
    lo[1] = 0
    size = np.maximum(hi - lo, .06)
    props.append([round(float(x), 3) for x in (*((lo + hi) / 2), *size)])
for q in np.flatnonzero(~used):
    if parts[q][0] not in ('tire',): add(parts[q][2], parts[q][3])
for g in by['streetscape']['geometry']:
    n = mats[g['material']]
    if n.startswith('tree_leaf') or n == 'wire': continue
    v, i = geo(raw, g)
    for tri, lo, hi in components(v, i):
        if n == 'tree_bark':
            # 줄기만: 밑동 1.8m 구간의 폭
            p = v[i[tri].ravel(), :3]
            low = p[p[:, 1] < lo[1] + .4]
            lo[[0, 2]], hi[[0, 2]] = low[:, [0, 2]].min(0), low[:, [0, 2]].max(0)
        add(lo, hi)
print('props', len(props), collections.Counter(tuple(np.round(p[3:], 1)) for p in props).most_common(12))
json.dump({'cars': cars, 'colors': {c: [round(x, 3) for x in albedo[c]] for c in sorted({c[4] for c in cars})}, 'skip': ranges, 'props': props},
          open('assets/game/world/street.json', 'w'), separators=(',', ':'))
