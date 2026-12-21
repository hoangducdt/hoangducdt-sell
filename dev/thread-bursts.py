#!/usr/bin/env python3
import sys
import time
pid=int(sys.argv[1]); dur=float(sys.argv[2]); out=sys.argv[3]
f=open(f"/proc/{pid}/task/{pid}/schedstat","rb",buffering=0)
rows=[]
t_end=time.monotonic()+dur
prev=None
while time.monotonic()<t_end:
    f.seek(0); a=f.read().split()
    t=time.monotonic(); r=int(a[0]); n=int(a[2])
    rows.append((t,r,n))
    time.sleep(0.002)
ev=[]
for (_t0,r0,n0),(t1,r1,n1) in zip(rows,rows[1:]):
    if n1!=n0 or r1!=r0:
        ev.append((t1,r1-r0,n1-n0))
bursts=[]
for t,dr,dn in ev:
    if bursts and t-bursts[-1][0][-1]<0.006:
        bursts[-1][0].append(t); bursts[-1][1]+=dr; bursts[-1][2]+=dn
    else: bursts.append([[t],dr,dn])
t0=rows[0][0]
with open(out,"w") as o:
    o.write("t_s,cpu_us,slices\n")
    for ts,dr,dn in bursts: o.write(f"{ts[0]-t0:.4f},{dr/1000:.0f},{dn}\n")
tot=(rows[-1][1]-rows[0][1])/1e9; wall=rows[-1][0]-rows[0][0]
print(f"main thread cpu {tot:.3f}s in {wall:.1f}s = {100*tot/wall:.2f}% ; bursts={len(bursts)}")
