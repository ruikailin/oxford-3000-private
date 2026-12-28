#!/usr/bin/env python3
"""Optimize only referenced PNG and sentence MP3 assets of ready 2/3/4-letter entries.
Preserve all paths, dimensions, word pronunciation MP3s, source data, HTML and study code.
Writes an audit report, never modifies Git refs or credentials.
"""
import argparse, concurrent.futures, collections, hashlib, io, json, math, os, re, subprocess
from pathlib import Path
from PIL import Image
import numpy as np
p=argparse.ArgumentParser()
p.add_argument('--root',default='.')
p.add_argument('--length',type=int,required=True,choices=[2,3,4])
p.add_argument('--report',required=True)
p.add_argument('--workers',type=int,default=4)
p.add_argument('--dry-run',action='store_true')
args=p.parse_args()
root=Path(args.root).resolve()
rows=json.loads((root/'data/words.json').read_text())
group=[x for x in rows if x['length']==args.length and x['ready']]
assert len(group)=={2:29,3:176,4:508}[args.length]
jobs=[]
for row in group:
 w=row['id']
 assert re.fullmatch('[a-z][a-z-]*',w),(w,row)
 prefix=f'words/{w[0]}/{w}/'
 assert row['path']==prefix+'index.html'
 d=json.loads((root/prefix/'word.json').read_text())
 for s in d['senses']:
  rel=s['illustration'];assert re.fullmatch(r'illustrations/sense_\d+\.png',rel),(w,rel)
  jobs.append((prefix+rel,'image'))
  assert len(s['example_sentences'])==5
  for e in s['example_sentences']:
   rel=e['audio'];assert re.fullmatch(r'audio/examples/sense_\d+_example_\d+\.mp3',rel),(w,rel)
   jobs.append((prefix+rel,'sentence'))
assert len(jobs)=={2:594,3:3744,4:10662}[args.length],len(jobs)
assert len(set(jobs))==len(jobs)
def sha(b):return hashlib.sha256(b).hexdigest()
def to_pcm(data):
 pcm=subprocess.check_output(['ffmpeg','-nostdin','-v','error','-threads','1','-i','pipe:0','-ac','1','-ar','24000','-f','f32le','pipe:1'],input=data)
 a=np.frombuffer(pcm,np.float32);assert len(a)>0 and np.isfinite(a).all()
 return a
def optimize(job):
 rel,typ=job;f=root/rel
 assert f.is_file() and not f.is_symlink()
 old=f.read_bytes();record={'path':rel,'type':typ,'original_bytes':len(old),'original_sha256':sha(old)}
 if typ=='image':
  with Image.open(io.BytesIO(old)) as im:
   im.load();a=np.asarray(im.convert('RGBA')).astype(np.float32)
   # Prefer optimized lossless PNG if palette conversion does not meet quality floor.
   buf=io.BytesIO();im.save(buf,format='PNG',optimize=True);lossless=buf.getvalue()
   source=im.convert('RGBA') if im.mode in ('RGBA','LA') or 'transparency' in im.info else im.convert('RGB')
   q=source.quantize(colors=256,method=Image.Quantize.FASTOCTREE if source.mode=='RGBA' else Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE)
   buf=io.BytesIO();q.save(buf,format='PNG',optimize=True);candidate=buf.getvalue()
   with Image.open(io.BytesIO(candidate)) as t:
    assert t.size==im.size;b=np.asarray(t.convert('RGBA')).astype(np.float32)
   e=float(np.mean((a-b)**2));psnr=99 if e==0 else 10*math.log10(255*255/e)
   alpha_exact=bool(np.array_equal(a[:,:,3],b[:,:,3]))
   record.update(width=im.width,height=im.height,psnr_db=round(psnr,4),alpha_exact=alpha_exact)
   if psnr>=45 and alpha_exact and len(candidate)<len(lossless):new=candidate;method='png256'
   else:new=lossless;method='png_lossless';record.update(psnr_db=99.,alpha_exact=True)
   with Image.open(io.BytesIO(new)) as t:t.load();assert t.size==im.size
 else:
  # Keep source if already low bitrate/no size benefit; headword audio is never in jobs.
  import tempfile
  # Seekable input and output preserve LAME/Xing gapless duration metadata.
  with tempfile.TemporaryDirectory() as tmp:
   dst=Path(tmp)/'new.mp3'
   subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-threads','1','-i',str(f),'-c:a','libmp3lame','-b:a','48k','-ac','1','-ar','24000',str(dst)],check=True)
   candidate=dst.read_bytes()
   def pcm(path):
    raw=subprocess.check_output(['ffmpeg','-nostdin','-v','error','-threads','1','-i',str(path),'-ac','1','-ar','24000','-f','f32le','pipe:1'])
    return np.frombuffer(raw,np.float32)
   a,b=pcm(f),pcm(dst)
  assert len(a)>0 and len(b)>0 and np.isfinite(a).all() and np.isfinite(b).all()
  n=min(len(a),len(b));x,y=a[:n],b[:n];err=float(np.mean((x-y)**2));sig=float(np.mean(x*x))
  snr=99 if err==0 else 10*math.log10(sig/err) if sig>0 else -99
  corr=float(np.corrcoef(x,y)[0,1]);rms=float(np.sqrt(np.mean(a*a)));rms2=float(np.sqrt(np.mean(b*b)));delta=20*math.log10(rms2/rms) if rms>0 and rms2>0 else 99
  delta_ms=abs(len(a)-len(b))/24;peak2=float(np.max(np.abs(b)))
  record.update(duration_ms=round(len(a)/24,3),duration_delta_ms=round(delta_ms,3),snr_db=round(snr,4),correlation=round(corr,6),rms_delta_db=round(delta,4),peak=round(peak2,5))
  if delta_ms==0 and snr>=17 and corr>=0.99 and abs(delta)<=1 and peak2<=1.0: new=candidate;method='mp3_48'
  else:new=old;method='retained_quality_guard'
 if len(new)>=len(old):new=old;method='retained_size_or_quality'
 record.update(method=method,new_bytes=len(new),new_sha256=sha(new),changed=(new!=old))
 if record['changed'] and not args.dry_run:
  tmp=f.with_name(f.name+'.tmp');tmp.write_bytes(new);os.replace(tmp,f)
  assert sha(f.read_bytes())==record['new_sha256']
 return record
report=[]
with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as ex:
 for i,r in enumerate(ex.map(optimize,jobs),1):
  report.append(r)
  if i%200==0:print('Progress',args.length,i,len(jobs),flush=True)
summary={}
for typ in ('image','sentence'):
 a=[x for x in report if x['type']==typ]
 summary[typ]={'count':len(a),'changed':sum(x['changed'] for x in a),'original_bytes':sum(x['original_bytes'] for x in a),'new_bytes':sum(x['new_bytes'] for x in a),'methods':dict(collections.Counter(x['method'] for x in a))}
result={'length':args.length,'words':len(group),'original_paths':len(jobs),'summary':summary,'records':report,'dry_run':args.dry_run}
Path(args.report).write_text(json.dumps(result,separators=(',',':'))+'\n')
print('SUMMARY',json.dumps({k:v for k,v in result.items() if k!='records'}),flush=True)
