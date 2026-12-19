"""竞猜游戏（hilo、rally、mines、drop）的图集打包，只打 manifest 里有的包。用法：python3 wager_pack.py <png 目录> <仓库根目录>（png 目录旁边要有 svg/manifest.json）"""
import json,os,sys
from PIL import Image
png,out=sys.argv[1],sys.argv[2]
items=json.load(open(os.path.join(png,'../svg/manifest.json')))
targets={'hilo':'games/hilo/assets/hilo','rally':'games/rally/assets/rally','mines':'games/mines/assets/mines','drop':'games/drop/assets/drop'}
bgs={'hilo_bg':'games/hilo/assets/bg','rally_bg':'games/rally/assets/bg','mines_bg':'games/mines/assets/bg','drop_bg':'games/drop/assets/bg'}
report=[]
def pack(pack,dst,maxw=1024,pad=2):
    ims=[(i['name'],Image.open(f"{png}/{pack}/{i['name']}.png").convert('RGBA')) for i in items if i['pack']==pack]
    ims.sort(key=lambda t:-t[1].height)
    x=y=rowh=0; pos={}
    for n,im in ims:
        w,h=im.size
        if x+w+pad*2>maxw: x=0;y+=rowh;rowh=0
        pos[n]=(x+pad,y+pad); x+=w+pad*2; rowh=max(rowh,h+pad*2)
    H=y+rowh; H2=1
    while H2<H:H2*=2
    A=Image.new('RGBA',(maxw,H2),(0,0,0,0)); frames={}
    for n,im in ims:
        px,py=pos[n]
        # 1px extrude to avoid bleeding
        A.paste(im.crop((0,0,im.width,1)).resize((im.width,1)),(px,py-1)); A.paste(im.crop((0,im.height-1,im.width,im.height)),(px,py+im.height))
        A.paste(im.crop((0,0,1,im.height)),(px-1,py)); A.paste(im.crop((im.width-1,0,im.width,im.height)),(px+im.width,py))
        A.paste(im,(px,py))
        frames[n]={"frame":{"x":px,"y":py,"w":im.width,"h":im.height},"rotated":False,"trimmed":False,
                   "spriteSourceSize":{"x":0,"y":0,"w":im.width,"h":im.height},"sourceSize":{"w":im.width,"h":im.height}}
    os.makedirs(os.path.dirname(f"{out}/{dst}"),exist_ok=True)
    A.save(f"{out}/{dst}.webp",'WEBP',quality=88,method=6)
    json.dump({"frames":dict(sorted(frames.items())),"meta":{"app":"khelo24 content pipeline","version":"1","image":os.path.basename(dst)+".webp","format":"RGBA8888","size":{"w":maxw,"h":H2},"scale":"1"}},open(f"{out}/{dst}.json",'w'),indent=1)
    report.append((dst+'.webp',os.path.getsize(f"{out}/{dst}.webp")))
for p,d in targets.items():
    if any(i['pack']==p for i in items): pack(p,d)
for p,d in bgs.items():
    for i in items:
        if i['pack']==p:
            im=Image.open(f"{png}/{p}/{i['name']}.png").convert('RGB' if i['name'] in ('bg_sky','road','bg') else 'RGBA')
            f=f"{out}/{d}/{i['name']}.webp"; os.makedirs(os.path.dirname(f),exist_ok=True); im.save(f,'WEBP',quality=82,method=6); report.append((f.replace(out+'/',''),os.path.getsize(f)))
for f,s in report: print(f"{s/1024:7.1f} KB  {f}")
print('total', sum(s for _,s in report)//1024,'KB')
