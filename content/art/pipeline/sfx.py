import numpy as np, wave, os, subprocess, sys
SR=44100; out=sys.argv[1]
rng=np.random.default_rng(1)
def t(d): return np.arange(int(SR*d))/SR
def env(n,a=0.005,r=None,d=None):
    x=np.ones(n); A=int(SR*a); x[:A]=np.linspace(0,1,A) if A else 1
    if r is None: r=n/SR
    k=np.exp(-np.arange(n)/(SR*r/5)); return x*k
def tone(f0,d,f1=None,wave_='sine',r=None,vib=0):
    tt=t(d); f=np.linspace(f0,f1 or f0,len(tt))+vib*np.sin(2*np.pi*6*tt)
    ph=2*np.pi*np.cumsum(f)/SR
    w={'sine':np.sin(ph),'tri':2/np.pi*np.arcsin(np.sin(ph)),'sq':np.tanh(4*np.sin(ph))*0.6}[wave_]
    return w*env(len(tt),r=r or d)
def noise(d,lp=0.2,r=None):
    n=rng.standard_normal(int(SR*d)); y=np.zeros_like(n); a=lp
    for i in range(1,len(n)): y[i]=y[i-1]+a*(n[i]-y[i-1])
    return y/np.max(np.abs(y))*env(len(n),r=r or d)
def seq(*parts):
    L=max(int(SR*o)+len(p) for o,p in parts); y=np.zeros(L)
    for o,p in parts: s=int(SR*o); y[s:s+len(p)]+=p
    return y
def save(name,y):
    y=y/np.max(np.abs(y))*0.85; os.makedirs(os.path.dirname(f"{out}/{name}"),exist_ok=True)
    w=wave.open('/tmp/x.wav','wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((y*32767).astype(np.int16).tobytes()); w.close()
    subprocess.run(['ffmpeg','-loglevel','error','-y','-i','/tmp/x.wav','-c:a','libvorbis','-q:a','3',f"{out}/{name}.ogg"],check=True)
    subprocess.run(['ffmpeg','-loglevel','error','-y','-i','/tmp/x.wav','-c:a','libmp3lame','-b:a','64k',f"{out}/{name}.mp3"],check=True)
C='content/art/audio/'; R='games/runner/assets/audio/'; M='games/match3/assets/audio/'; K='games/cricket/assets/audio/'
save(C+'ui_click',tone(1200,.06,800,'tri',r=.05))
save(C+'sun_spend',seq((0,tone(880,.12,'tri' and 880,'tri')),(.08,tone(1320,.25,None,'tri')),(.08,tone(1760,.3,None,'sine')*.4)))
save(C+'sun_gain',seq(*[(i*.07,tone(f,.2,None,'tri')) for i,f in enumerate([784,988,1175,1568])]))
save(C+'win',seq(*[(i*.12,tone(f,.35 if i<4 else .7,None,'tri')) for i,f in enumerate([523,659,784,1047,1319])]))
save(C+'lose',seq(*[(i*.18,tone(f,.4,f*.97,'tri')) for i,f in enumerate([392,349,311,262])]))
save(C+'error',seq((0,tone(220,.12,None,'sq')),(.14,tone(196,.2,None,'sq'))))
save(R+'coin',seq((0,tone(1320,.06,None,'sq')),(.05,tone(1760,.18,None,'sq'))))
save(R+'jump',tone(300,.22,700,'tri'))
save(R+'slide',noise(.3,.08)*.8)
save(R+'hit',seq((0,noise(.25,.3)),(0,tone(160,.3,60,'sine'))))
save(R+'revive',seq(*[(i*.05,tone(400+i*120,.25,None,'tri')*.7) for i in range(8)]))
save(R+'powerup',tone(500,.45,1500,'sq',vib=30))
save(R+'bark',seq((0,tone(520,.09,300,'sq')),(.14,tone(560,.09,320,'sq'))))
save(M+'swap',noise(.12,.15)*.6+tone(600,.12,900,'sine')*.4)
save(M+'match',seq((0,tone(988,.15,None,'tri')),(.03,tone(1319,.2,None,'sine'))))
save(M+'combo',seq(*[(i*.06,tone(988*(2**(i/12*3)),.2,None,'tri')) for i in range(5)]))
save(M+'crate_break',seq((0,noise(.2,.5)),(0,tone(180,.15,90,'sq')*.5)))
save(M+'special',tone(300,.5,1800,'sine',vib=40))
save(M+'invalid',tone(260,.15,230,'sq')*.6)
save(K+'bat_hit',seq((0,noise(.05,.9)),(0,tone(900,.12,600,'sine'))))
save(K+'whoosh',noise(.35,.05))
save(K+'wicket',seq((0,noise(.12,.7)),(.02,tone(1400,.08,None,'tri')),(.1,tone(1100,.08,None,'tri'))))
# crowd: band-limited noise with swells
c=noise(2.2,.12,r=6); tt=t(2.2); c*= (0.4+0.6*np.sin(np.pi*tt/2.2))
save(K+'crowd_cheer',c)
save(K+'four',seq(*[(i*.1,tone(f,.3,None,'tri')) for i,f in enumerate([659,784,988])]))
save(K+'six',seq(*[(i*.09,tone(f,.35,None,'tri')) for i,f in enumerate([659,784,988,1319])]))
