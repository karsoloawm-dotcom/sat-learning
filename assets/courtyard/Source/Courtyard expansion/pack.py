from pathlib import Path
import sys,base64,gzip,json,struct
d=Path(sys.argv[1]);w=Path(sys.argv[2])
base=(d/'template.html').read_text('utf-8-sig')
lib=(w/'assets/we-will-be-okay/vendor/three.module.min.mjs').read_text(encoding='utf-8')
license=(w/'assets/we-will-be-okay/vendor/THREE-LICENSE.txt').read_text(encoding='utf-8')
lib='/*\n'+license+'\n*/\n'+lib
assert '</script' not in lib.lower()
packed=base.replace('@@THREE@@',lib).replace('@@APP@@',(d/'walk.mjs').read_text('utf-8-sig'))
strings=(d.parent.parent/'strings.mjs').read_text(encoding='utf-8')
assert '</script' not in strings.lower()
packed=packed.replace('<script type="module">','<script type="module">\n'+strings+'\n',1)
# The ring and steelwork are procedural. Ship only the original door meshes.
source=gzip.decompress((d/'courtyard.bin.gz').read_bytes())
header_size=struct.unpack_from('<I',source)[0]
records=json.loads(source[4:4+header_size])
data_offset=4+(header_size+3)//4*4
payload=bytearray()
door=[mesh for mesh in records if mesh['kind']=='01']
for mesh in door:
    for field,count in [('p',mesh['count']),('n',mesh['count']),('i',mesh['ic'])]:
        offset=data_offset+mesh[field]
        mesh[field]=len(payload)
        payload.extend(source[offset:offset+4*count])
header=json.dumps(door,separators=(',',':')).encode()
binary=struct.pack('<I',len(header))+header+bytes(-len(header)%4)+payload
for name,data in [('atlas',(d/'sky.png').read_bytes()),('mesh',gzip.compress(binary,mtime=0))]:
    packed=packed.replace('@@'+name.upper()+'@@',base64.b64encode(data).decode())
name='Suzume - courtyard walkthrough.html'
for output in (d/name, d.parent.parent/name):
    output.write_text(packed,encoding='utf-8')
print('Offline HTML built',len(packed),'characters')

