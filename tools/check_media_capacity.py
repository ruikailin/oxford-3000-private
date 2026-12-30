"""Audit the live default-branch source bytes and capacity guardrails."""
import argparse,json,urllib.request
REPOS={'main':'oxford-3000-private','image':'oxford-3000-image','audio':'oxford-3000-audio'}
CAP=1_000_000_000
WARN=800_000_000
STOP=900_000_000
def get_json(url):
 req=urllib.request.Request(url,headers={'User-Agent':'Oxford-capacity-audit','Accept':'application/vnd.github+json'})
 with urllib.request.urlopen(req,timeout=90) as r:return json.load(r)
def measure(repo):
 base='https://api.github.com/repos/ruikailin/'+repo
 branch=get_json(base+'/branches/main')
 tree=branch['commit']['commit']['tree']['sha']
 data=get_json(base+'/git/trees/'+tree+'?recursive=1')
 if data['truncated']:raise RuntimeError('Recursive tree truncated; audit subtrees before publishing.')
 return sum(e['size'] for e in data['tree'] if e['type']=='blob'),branch['commit']['sha']
def main():
 p=argparse.ArgumentParser()
 for key in REPOS:p.add_argument('--'+key+'-delta',type=int,default=0,help='Projected net new bytes')
 a=p.parse_args();out={};stop=False
 for k,repo in REPOS.items():
  size,head=measure(repo)
  projected=size+getattr(a,k+'_delta')
  state='STOP' if projected>=STOP else 'WARN' if projected>=WARN else 'OK'
  stop|=state=='STOP'
  out[k]={'repo':repo,'head':head,'bytes':size,'projected_bytes':projected,'remaining_bytes':CAP-projected,'state':state}
 print(json.dumps(out,indent=2))
 if stop:raise SystemExit(2)
if __name__=='__main__':main()
