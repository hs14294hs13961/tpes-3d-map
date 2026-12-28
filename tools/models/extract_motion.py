"""從「套好動作的人物 GLB」只抽出骨架和動作（不含網格、貼圖），給網站共用。

用法：python3 -I tools/models/extract_motion.py 輸入.glb 輸出.glb
"""
import json
import struct
import sys


def main(src, dst):
    raw = open(src, 'rb').read()
    n = struct.unpack('<I', raw[12:16])[0]
    j = json.loads(raw[20:20 + n])
    blob = raw[20 + n + 8:]
    out = bytearray()
    accessors, views = [], []

    def copy(i):
        a = dict(j['accessors'][i])
        v = j['bufferViews'][a['bufferView']]
        size = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']] * 4
        assert a['componentType'] == 5126 and v.get('byteStride', size) == size
        at = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': size * a['count']})
        out.extend(blob[at:at + size * a['count']])
        a.update(bufferView=len(views) - 1, byteOffset=0)
        accessors.append(a)
        return len(accessors) - 1

    seen = {}
    ref = lambda i: seen.setdefault(i, None) if seen.get(i) is not None else seen.__setitem__(i, copy(i)) or seen[i]
    nodes = [{k: v for k, v in nd.items() if k not in ('mesh', 'skin')} for nd in j['nodes']]
    anims = []
    for an in j['animations'][:1]:
        chans, samps = [], []
        for c in an['channels']:
            name, path = nodes[c['target']['node']].get('name'), c['target']['path']
            if path != 'rotation' and not (path == 'translation' and name == 'Hips'):
                continue
            s = an['samplers'][c['sampler']]
            samps.append({'input': ref(s['input']), 'output': ref(s['output']), 'interpolation': s.get('interpolation', 'LINEAR')})
            chans.append({'sampler': len(samps) - 1, 'target': c['target']})
        anims.append({'name': an.get('name', 'move'), 'channels': chans, 'samplers': samps})
    g = {'asset': {'version': '2.0'}, 'scene': j.get('scene', 0), 'scenes': j['scenes'], 'nodes': nodes, 'animations': anims,
         'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(out)}]}
    head = json.dumps(g, separators=(',', ':'), ensure_ascii=False).encode()
    head += b' ' * (-len(head) % 4)
    with open(dst, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(out)))
        f.write(struct.pack('<I4s', len(head), b'JSON') + head + struct.pack('<I4s', len(out), b'BIN\0') + out)
    print(dst, 28 + len(head) + len(out), 'bytes', len(anims[0]['channels']), '條動作')


main(*sys.argv[1:3])
