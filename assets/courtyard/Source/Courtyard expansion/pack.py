from pathlib import Path
import sys,base64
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
for name,code in [('atlas','sky.png'),('mesh','courtyard.bin.gz')]:
    packed=packed.replace('@@'+name.upper()+'@@',base64.b64encode((d/code).read_bytes()).decode())
name='Suzume - courtyard walkthrough.html'
for output in (d/name, d.parent.parent/name):
    output.write_text(packed,encoding='utf-8')
print('Offline HTML built',len(packed),'characters')

