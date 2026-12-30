import json, re, pathlib, argparse, collections
p=argparse.ArgumentParser()
p.add_argument('--root',type=pathlib.Path,required=True);p.add_argument('--image',type=pathlib.Path,required=True);p.add_argument('--audio',type=pathlib.Path,required=True);p.add_argument('--apply',action='store_true')
args=p.parse_args()
root=args.root
words=json.loads((root/'data/words.json').read_text())
ids={r['id']:r for r in words if r['ready'] and 4<=r['length']<=6}
assert len(ids)==1515
maps={}
for kind in ('image','audio'):
 d=json.loads(getattr(args,kind).read_text())
 entries=d['files'] if isinstance(d,dict) else d
 for e in entries:
  parts=e['path'].split('/')
  assert parts[0]=='words' and parts[2] in ids and (parts[3]==('illustrations' if kind=='image' else 'audio'))
  base='/'.join(parts[:3]); rel='/'.join(parts[3:])
  maps.setdefault(base,{})[rel]=f'https://ruikailin.github.io/oxford-3000-{kind}/'+e['path']
assert len(maps)==1515
pat=re.compile(r'''(?<![\w/.:\-])(?:\./)?(?:audio|illustrations)/[A-Za-z0-9_./-]+?\.(?:mp3|wav|ogg|m4a|aac|flac|opus|png|webp|jpg|jpeg|svg|gif|avif)(?=[\s"'<>),;\]}]|$)''',re.I)
stats=collections.Counter(); missing=[]; unref=[]; changes=[]
for base,mp in sorted(maps.items()):
 for f in ('index.html','word.json'):
  path=root/base/f;text=path.read_text()
  refs=set(); unknown=set()
  def sub(m):
   rel=m.group(0).removeprefix('./')
   if rel not in mp:
    unknown.add(rel);return m.group(0)
   refs.add(rel);return mp[rel]
  out=pat.sub(sub,text)
  if unknown:missing.append((base,f,sorted(unknown)))
  if f=='index.html':
   absent=set(mp)-refs
   if absent:unref.append((base,sorted(absent)))
  if f=='word.json':
   json.loads(out)
  assert out!=text,(base,f)
  stats['files']+=1;stats[f]+=1;stats['references']+=len(refs)
  changes.append((path,out))
print('stats',dict(stats),'missing count',len(missing),'unreferenced on HTML',len(unref))
print('missing sample',missing[:10]);print('unreferenced sample',unref[:10])
assert not missing
# Files included in subsite can be valid historical auxiliary audio/image; ensure no relevant HTML paths left behind.
if args.apply:
 for path,out in changes:path.write_text(out)
 print('wrote',len(changes),'files')
