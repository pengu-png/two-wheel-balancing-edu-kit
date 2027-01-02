"""Serial diagnostic only. Refuses to arm any drive-enabled image."""
import argparse
import statistics
import time
import threading
import winsound
import serial

parser=argparse.ArgumentParser()
parser.add_argument('--test',choices=['baseline','tilt','loss','stop'],required=True)
mode=parser.parse_args().test
clock=time.monotonic
samples=[]
interrupted=None
with serial.Serial('COM10',115200,timeout=.03,write_timeout=.1) as s:
    deadline=clock()+25
    last=ready=prev=None
    beat=0
    identified=armed=drop=False
    try:
        while clock()<deadline:
            if last and clock()-last>.25: raise RuntimeError('stale telemetry')
            if last and not drop and clock()-beat>.09:
                s.write(b'HB\n')
                beat=clock()
            line=s.readline().decode('ascii','replace').strip()
            if 'self-tests' in line:
                print(line)
                if identified or line!='Supported DRY self-tests PASS': raise RuntimeError('image mismatch')
                identified=True
            if line.startswith('EVENT'): print(line)
            f=line.split(',')
            if len(f)!=14 or not f[0].isdigit(): continue
            if not identified or int(f[13]): raise RuntimeError(line)
            last=clock()
            state=f[1]
            if state!=prev: print(line)
            if state=='READY':
                if ready is None: ready=last
                if not armed and last-ready>1:
                    s.write(b'HB\nARM\n')
                    armed=True
            else: ready=None
            if state=='ACTIVE':
                if prev!=state and mode=='tilt':
                    threading.Thread(target=winsound.Beep,args=(850,350),daemon=True).start()
                samples.append((float(f[3]),float(f[11]),float(f[12]),int(f[4])))
                if int(f[9])>=500:
                    if mode=='loss': drop=True
                    if mode=='stop': s.write(b'STOP\n')
            if state=='STOPPED':
                if not samples or f[2]!={'loss':'heartbeat','stop':'serial'}.get(mode,'timeout'):
                    interrupted=line
                break
            prev=state
        else: raise RuntimeError('timeout')
    finally:
        if identified: s.write(b'!\n')
if samples and mode in ('baseline','tilt'):
    print('N',len(samples))
    for label,col in zip(('pitch','rate','request','high_us'),zip(*samples)):
        print(label,'min mean max sd',*[round(x,3) for x in (min(col),statistics.mean(col),max(col),statistics.pstdev(col))])
    for kp,kd in [(1.5,.08),(1.5,.05),(1.25,.08),(1.25,.05)]:
        cmd=[max(-15,min(15,kp*p+kd*g)) for p,g,_,_ in samples]
        print(kp,kd,'peak',round(max(map(abs,cmd)),3),'outside threshold',sum(abs(x)>=.8 for x in cmd))
    print('trace pitch/rate/request', [row[:3] for row in samples[::20]])

if interrupted: raise RuntimeError(interrupted)
