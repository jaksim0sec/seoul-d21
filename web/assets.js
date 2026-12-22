const root = new URL("../", import.meta.url);
async function request(path){
  const response = await fetch(new URL(path, root));
  if(!response.ok) throw new Error(path + " HTTP " + response.status);
  return response;
}
const manifest = () => manifestPromise ??= request("assets/game/manifest.json").then(r=>r.json());
let manifestPromise;
async function assetBlob(name){
  const paths = (await manifest()).assets[name];
  if(!paths?.length) throw new Error("자산 누락: " + name);
  const parts = await Promise.all(paths.map(path => request(path).then(r => r.blob())));
  return new Blob(parts);
}
export async function loadBinary(name){
  return (await assetBlob(name)).arrayBuffer();
}
async function loadGzip(name){
  const blob = await assetBlob(name);
  return new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}
export async function loadWorldAssets(){
  const base = "assets/game/world/";
  const json = path => request(base + path).then(r=>r.json());
  const [data, patterns, entityParts, bin, patternBin, lightField, street, pvs, pvsBytes] = await Promise.all([
    json("ikseon.json"), json("patterns.json"),
    json("entities.json").then(paths=>Promise.all(paths.map(json))),
    loadGzip("ikseon"), loadGzip("patterns"), loadBinary("light"),
    json("street.json"), json("visibility.json"), request(base + "visibility.bin").then(r=>r.arrayBuffer())
  ]);
  data.entities = entityParts.flat();
  return {data, patterns, bin, patternBin, lightField, street, visibility: {meta: pvs, bytes: new Uint8Array(pvsBytes)}};
}
