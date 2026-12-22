"""월드 바이너리 읽기 공용 함수. 저장소 루트에서 실행한다."""
import json, gzip
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

A = 'assets/game/'

def load():
    man = json.load(open(A + 'manifest.json'))['assets']
    raw = gzip.decompress(b''.join(open(p, 'rb').read() for p in man['ikseon']))
    data = json.load(open(A + 'world/ikseon.json'))
    ents = []
    for p in json.load(open(A + 'world/entities.json')):
        ents += json.load(open(A + 'world/' + p))
    return raw, data, ents

def geo(raw, g):
    v = np.frombuffer(raw, '<f4', g['vertexCount'] * 9, g['vertexOffset']).reshape(-1, 9)
    i = np.frombuffer(raw, '<u4', g['indexCount'], g['indexOffset']).reshape(-1, 3)
    return v, i

def components(v, i):
    """위치가 같은 정점을 이어 붙인 연결 성분. 삼각형 순서대로 (삼각형 번호, 최소, 최대) 목록."""
    key = np.round(v[:, :3] * 1000).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    t = inv.ravel()[i]
    n = t.max() + 1
    m = coo_matrix((np.ones(len(t) * 2), (np.r_[t[:, 0], t[:, 1]], np.r_[t[:, 1], t[:, 2]])), shape=(n, n))
    label = connected_components(m, directed=False)[1][t[:, 0]]
    order = np.argsort(label, kind='stable')
    cuts = np.flatnonzero(np.diff(label[order])) + 1
    out = []
    for tri in np.split(order, cuts):
        p = v[i[tri].ravel(), :3]
        out.append((tri, p.min(0), p.max(0)))
    out.sort(key=lambda c: c[0].min())
    return out
