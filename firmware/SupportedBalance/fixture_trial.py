"""Windows fixture monitor. Disconnect motor power before opening COM10."""
import serial,time,msvcrt,winsound,threading
print('DRIVE test. Motor power OFF for serial open. Press lowercase a once at READY.')
print('Any other key cancels. Keep the physical cutoff accessible.')
import sys
dashboard = None
if sys.argv[1:] == ["--dashboard"]:
 from dashboard import Dashboard
 dashboard = Dashboard()
elif sys.argv[1:]:
 raise SystemExit("Usage: fixture_trial.py [--dashboard]")
def cue(p):
 if abs(p)<1: winsound.Beep(750,350)
 else:
  winsound.Beep(550,100)
  if p>0: time.sleep(.12);winsound.Beep(550,100)
with serial.Serial('COM10',115200,timeout=.03,write_timeout=.1) as s:
 clock=time.monotonic
 end=clock()+200
 identified=armed=False
 beat=tone=0
 last=ready=prev=stop=None
 rows=[];permit=None
 try:
  while clock()<end:
   if last and clock()-last>.25: raise RuntimeError('stale')
   if last and clock()-beat>.09: s.write(b'HB\n');beat=clock()
   line=s.readline().decode('ascii','replace').strip()
   if 'self-tests' in line:
    print(line)
    if identified or line!='Supported DRIVE self-tests PASS': break
    identified=True
   if dashboard and identified: dashboard.reply(line)
   if line.startswith('EVENT'): print(line)
   f=line.split(',')
   if len(f)!=14 or not f[0].isdigit(): continue
   if not identified: print(line);break
   last=clock()
   if dashboard: dashboard.sample(s,f,armed)
   t,state,p,u,l,r,el,er=int(f[0]),f[1],float(f[3]),*map(int,f[4:9])
   if state!=prev or state=='ACTIVE': print(line)
   if state=='ACTIVE' and prev!=state: threading.Thread(target=winsound.Beep,args=(1350,550),daemon=True).start()
   prev=state
   if state not in ('READY','WAIT') and not armed and state!='STOPPED': break
   if state in ('READY','WAIT') and last>tone:
    threading.Thread(target=cue,args=(p,),daemon=True).start()
    tone=last+1.5
    print('align',p,state,el,er)
   if state!='READY': ready=None
   elif ready is None: ready=last
   if msvcrt.kbhit():
    key=msvcrt.getwch()
    if key!='a' or armed or permit or state!='READY': print('cancelled'); break
    if dashboard and not dashboard.confirmed: print('Apply and verify PID first'); break
    permit=last
   if permit and not armed:
    if last-permit>5: print('expired'); break
    if ready and not armed and not (el or er or u):
     s.write(b'HB\nARM\n');armed=True;print('ARM sent')

   if state=='ACTIVE':
    rows.append((p,u,l,r))
    if abs(p)>6 or el or er or abs(u)>187 or abs(l-rows[0][2])>=100 or abs(r-rows[0][3])>=100: s.write(b'!\n')
   if state=='STOPPED':
    if stop is None: stop=t
    if t-stop>=900:
     print('final',line,'ranges',[(min(c),max(c)) for c in zip(*rows)]);break
 finally:
  if identified:s.write(b'!\n')
