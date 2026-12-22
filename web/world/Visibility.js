// 미리 구운 위치별 가시 물체 표(tools/bake/pvs.py). 표 범위 밖이면 전부 보이는 것으로 본다.
export class Visibility {
    constructor(meta, bytes) {
        this.meta = meta;
        this.bytes = bytes;
        this.index = new Map(meta.objects.map((name, i) => [name, i]));
        this.row = -1;
    }
    /** 카메라 위치의 칸을 고른다. 칸이 바뀌면 true. */
    locate(p) {
        const { cell, origin, size, layers, stride } = this.meta;
        const x = Math.floor((p.x - origin[0]) / cell), z = Math.floor((p.z - origin[1]) / cell);
        const layer = layers.findIndex(top => p.y <= top);
        const inside = layer >= 0 && p.y > -1 && x >= 0 && z >= 0 && x < size[0] && z < size[1];
        const row = inside ? ((layer * size[1] + z) * size[0] + x) * stride : -1;
        const changed = row !== this.row;
        this.row = row;
        return changed;
    }
    visible(i) {
        return this.row < 0 || i === undefined || (this.bytes[this.row + (i >> 3)] >> (i & 7) & 1) === 1;
    }
}
