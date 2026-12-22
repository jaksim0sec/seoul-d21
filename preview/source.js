// 저장소 안에서 볼 때: 게임 자산을 그대로 읽는다
const A = '../assets/game/', get = p => fetch(new URL(p, import.meta.url)).then(r => { if (!r.ok) throw Error(p + ' ' + r.status); return r; });
export const json = n => get(A + 'world/' + n).then(r => r.json());
export async function bin() {
    const { assets } = await get(A + 'manifest.json').then(r => r.json()), parts = await Promise.all(assets.patterns.map(p => get('../' + p).then(r => r.blob())));
    return new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
