# 竞猜游戏的大厅横幅(1600x800)和详情海报(720x1280)：用游戏图集和背景拼出，数字用 Baloo 2 画上。
# 先跑 wager.py / wager_pack.py 生成图集，再跑：python3 content/art/pipeline/wager_lobby.py（需要 Pillow、numpy）
import json
from PIL import Image
import os
R=os.path.abspath(os.path.join(os.path.dirname(__file__),'../../..'))+'/'
def atlas(g):
    im=Image.open(f'{R}games/{g}/assets/{g}.webp').convert('RGBA'); fr=json.load(open(f'{R}games/{g}/assets/{g}.json'))['frames']
    def get(n,scale=1.0,rot=0):
        f=fr[n]['frame']; c=im.crop((f['x'],f['y'],f['x']+f['w'],f['y']+f['h']))
        if n in NUMS: c=numbered(c,NUMS[n])
        if scale!=1: c=c.resize((int(c.width*scale),int(c.height*scale)),Image.LANCZOS)
        if rot: c=c.rotate(rot,expand=True,resample=Image.BICUBIC)
        return c
    return get
NUMS={}
from PIL import ImageFont, ImageDraw
import numpy as np
FONTP=R+'content/art/fonts/Baloo2-Variable.woff2'
def numbered(c,spec):
    txt,col,test=spec
    a=np.array(c); m=test(a)
    H,W=m.shape; best=None;seen=np.zeros_like(m)
    for y0 in range(0,H,4):
        for x0 in range(0,W,4):
            if m[y0,x0] and not seen[y0,x0]:
                st=[(y0,x0)];seen[y0,x0]=True;pts=[]
                while st:
                    y,x=st.pop();pts.append((y,x))
                    for dy,dx in ((1,0),(-1,0),(0,1),(0,-1)):
                        yy,xx=y+dy,x+dx
                        if 0<=yy<H and 0<=xx<W and m[yy,xx] and not seen[yy,xx]: seen[yy,xx]=True;st.append((yy,xx))
                if best is None or len(pts)>len(best): best=pts
    if not best: return c
    ys=np.array([p[0] for p in best]);xs=np.array([p[1] for p in best]);cx,cy=xs.mean(),ys.mean();r=(len(best)/np.pi)**0.5
    f=ImageFont.truetype(FONTP,int(r*1.35)); f.set_variation_by_name('ExtraBold')
    c=c.copy(); ImageDraw.Draw(c).text((cx,cy),txt,font=f,fill=col,anchor='mm'); return c
def cover_fill(p,W,H,anchor=0.5):
    im=Image.open(p).convert('RGBA'); s=max(W/im.width,H/im.height)
    im=im.resize((int(im.width*s)+1,int(im.height*s)+1),Image.LANCZOS)
    x=(im.width-W)//2; y=int((im.height-H)*anchor); return im.crop((x,y,x+W,y+H))
def paste(base,img,cx,cy): base.alpha_composite(img,(int(cx-img.width/2),int(cy-img.height/2)))
def strip(base,p,y,h):
    t=Image.open(p).convert('RGBA'); s=h/t.height; t=t.resize((int(t.width*s),h),Image.LANCZOS)
    x=0
    while x<base.width: base.alpha_composite(t,(x,y)); x+=t.width
def line(base,a,b,col=(255,255,255,170),w=2):
    from PIL import ImageDraw
    ImageDraw.Draw(base).line([a,b],fill=col,width=w)
# ---- hilo
cream=lambda a:(a[...,0]>240)&(a[...,1]>225)&(a[...,2]>190)&(a[...,2]<245)&(a[...,3]>200)
white=lambda a:(a[...,0]>248)&(a[...,1]>248)&(a[...,2]>248)&(a[...,3]>200)
INKC=(29,43,83,255)
NUMS.update({'kite_saffron':('9',INKC,cream),'kite_teal':('12',INKC,cream),'kite_rose':('4',INKC,cream),'kite_leaf':('7',INKC,cream),
  'auto_0':('1',INKC,white),'auto_1':('2',INKC,white),'auto_2':('3',INKC,white),'auto_3':('4',INKC,white)})
g=atlas('hilo')
def hilo(W,H,right):
    b=cover_fill(R+'games/hilo/assets/bg/bg_sky.webp',W,H,0.2)
    roof=Image.open(R+'games/hilo/assets/bg/roof.webp').convert('RGBA'); s=W/roof.width; roof=roof.resize((W,int(roof.height*s)),Image.LANCZOS)
    rh=min(roof.height,int(H*0.32)); b.alpha_composite(roof.crop((0,0,W,rh)) if False else roof,(0,H-roof.height+ (roof.height-rh)))
    u=H/800
    if right:
        kites=[('kite_saffron',0.62*W,0.30*H,1.5,-8),('kite_teal',0.83*W,0.20*H,1.1,10),('kite_rose',0.47*W,0.16*H,0.8,-14),('kite_leaf',0.92*W,0.45*H,0.75,6)]
        fx,fy=0.72*W,H-0.30*H
    else:
        kites=[('kite_saffron',0.48*W,0.30*H,0.95,-8),('kite_teal',0.80*W,0.13*H,0.62,10),('kite_rose',0.20*W,0.14*H,0.55,-14),('kite_leaf',0.82*W,0.44*H,0.48,6)]
        fx,fy=0.5*W,H-0.2*H
    fl=g('flyer_cheer',1.2*u)
    hand=(fx+fl.width*0.15,fy-fl.height*0.35)
    for n,x,y,sc,r in kites:
        k=g(n,sc*u,r); line(b,hand,(x,y+k.height*0.4),(255,255,255,150),max(1,int(2*u)))
    for n,x,y,sc,r in kites: paste(b,g(n,sc*u,r),x,y)
    paste(b,fl,fx,fy)
    return b.convert('RGB')
hilo(1600,800,True).save(R+'apps/lobby/public/banners/hilo.webp',quality=88)
hilo(720,1280,False).save(R+'apps/lobby/public/posters/hilo.webp',quality=88)
# ---- rally
g=atlas('rally')
def rally(W,H,right):
    b=cover_fill(R+'games/rally/assets/bg/bg_sky.webp',W,H,0.0)
    ry=int(H*0.58) if right else int(H*0.62)
    strip(b,R+'games/rally/assets/bg/far.webp',ry-int(H*0.30),int(H*0.30))
    strip(b,R+'games/rally/assets/bg/near.webp',ry-int(H*0.22),int(H*0.24))
    strip(b,R+'games/rally/assets/bg/road.webp',ry,H-ry)
    u=H/800 if right else W/900
    lanes=[ry+int((H-ry)*f) for f in (0.22,0.48,0.76)]
    if right: xs=[0.86*W,0.66*W,0.78*W]
    else: xs=[0.62*W,0.35*W,0.55*W]
    for i,(x,y) in enumerate(zip(xs,lanes)):
        car=g(f'auto_{i}',1.25*u if right else 1.3*u)
        d=g('dust',0.9*u); paste(b,d,x-car.width*0.62,y+car.height*0.25)
        paste(b,car,x,y)
    fl=g('flag',1.0*u); paste(b,fl,(0.95*W if right else 0.85*W),ry-fl.height*0.2)
    return b.convert('RGB')
rally(1600,800,True).save(R+'apps/lobby/public/banners/rally.webp',quality=88)
rally(720,1280,False).save(R+'apps/lobby/public/posters/rally.webp',quality=88)
