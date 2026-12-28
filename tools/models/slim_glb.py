"""把 AI 產生的 GLB 模型變小：只留顏色貼圖、縮小並重新壓縮。
用法：python3 tools/models/slim_glb.py 輸入.glb 輸出.glb [貼圖邊長，預設 1024]   需要 Pillow
"""
import io, json, struct, sys
from PIL import Image


def slim(src, dst, size=1024):
    b = open(src, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n])
    blob = b[20 + n + 8:]
    view = lambda i: blob[j['bufferViews'][i].get('byteOffset', 0):][:j['bufferViews'][i]['byteLength']]
    tex_image = lambda t: t.get('extensions', {}).get('EXT_texture_webp', t).get('source')
    keep = []
    for m in j.get('materials', []):
        p = m.get('pbrMetallicRoughness', {})
        ref = p.get('baseColorTexture') or m.get('emissiveTexture')
        img = tex_image(j['textures'][ref['index']]) if ref else None
        if img is not None and img not in keep:
            keep.append(img)
        m.clear()
        m['pbrMetallicRoughness'] = {'metallicFactor': 0, 'roughnessFactor': 1}
        if img is not None:
            m['pbrMetallicRoughness']['baseColorTexture'] = {'index': keep.index(img)}
    used = set()
    for mesh in j['meshes']:
        for pr in mesh['primitives']:
            pr['attributes'] = {k: v for k, v in pr['attributes'].items() if k in ('POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0')}
            used.update(pr['attributes'].values())
            if 'indices' in pr:
                used.add(pr['indices'])
    for a in j.get('animations', []):
        for s in a['samplers']:
            used.update((s['input'], s['output']))
    for s in j.get('skins', []):
        if 'inverseBindMatrices' in s:
            used.add(s['inverseBindMatrices'])
    out, views, vmap = bytearray(), [], {}

    def add(data, extra=None):
        while len(out) % 4:
            out.append(0)
        views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(data), **(extra or {})})
        out.extend(data)
        return len(views) - 1
    accs, amap = [], {}
    for i, a in enumerate(j['accessors']):
        if i not in used:
            continue
        v = a.get('bufferView')
        if v is not None:
            if v not in vmap:
                old = j['bufferViews'][v]
                vmap[v] = add(view(v), {k: old[k] for k in ('byteStride', 'target') if k in old})
            a = {**a, 'bufferView': vmap[v]}
        amap[i] = len(accs)
        accs.append(a)
    for mesh in j['meshes']:
        for pr in mesh['primitives']:
            pr['attributes'] = {k: amap[v] for k, v in pr['attributes'].items()}
            if 'indices' in pr:
                pr['indices'] = amap[pr['indices']]
    for a in j.get('animations', []):
        for s in a['samplers']:
            s['input'], s['output'] = amap[s['input']], amap[s['output']]
    for s in j.get('skins', []):
        if 'inverseBindMatrices' in s:
            s['inverseBindMatrices'] = amap[s['inverseBindMatrices']]
    images = []
    for i in keep:
        im = Image.open(io.BytesIO(view(j['images'][i]['bufferView']))).convert('RGB')
        im.thumbnail((size, size), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, 'WEBP', quality=82, method=6)
        images.append({'mimeType': 'image/webp', 'bufferView': add(buf.getvalue())})
    j['accessors'], j['bufferViews'], j['images'] = accs, views, images
    j['textures'] = [{'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': i}}} for i in range(len(images))]
    j['samplers'] = [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}]
    ext = [e for e in j.get('extensionsUsed', []) if e in ('KHR_mesh_quantization',)] + ['EXT_texture_webp']
    j['extensionsUsed'] = j['extensionsRequired'] = ext
    while len(out) % 4:
        out.append(0)
    j['buffers'] = [{'byteLength': len(out)}]
    t = json.dumps(j, separators=(',', ':')).encode()
    t += b' ' * (-len(t) % 4)
    with open(dst, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(t) + len(out)) + struct.pack('<I4s', len(t), b'JSON') + t + struct.pack('<I4s', len(out), b'BIN\0') + out)
    print(dst.split('/')[-1], len(b) // 1024, '→', (28 + len(t) + len(out)) // 1024, 'KB')


if __name__ == '__main__':
    slim(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 1024)
