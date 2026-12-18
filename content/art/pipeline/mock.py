import random
from PIL import Image
P='/home/claude/build/png/'
L=lambda n:Image.open(P+n+'.png').convert('RGBA')
def sc(im,f): return im.resize((int(im.width*f),int(im.height*f)),Image.LANCZOS)
out=[]
# runner
S=Image.new('RGBA',(720,1280));sky=L('runner_bg/bg_sky').resize((720,1280));S.alpha_composite(sky)
far=L('runner_bg/bg_far');S.alpha_composite(far.crop((0,0,720,400)),(0,520))
near=L('runner_bg/bg_near');S.alpha_composite(near.crop((100,0,820,360)),(0,620))
g=L('runner_bg/ground')
for x in range(0,720,256):
    for y in range(980,1280,160):S.alpha_composite(g if y==980 else g.crop((0,24,256,160)).resize((256,160)),(x,y))
S.alpha_composite(sc(L('runner/hero_run_0'),1.3),(110,742))
S.alpha_composite(L('runner/obs_barrier'),(470,878))
for i in range(5):S.alpha_composite(sc(L('ui/sun_coin'),.55),(330+i*60,760-abs(i-2)*20))
S.alpha_composite(sc(L('runner/obs_dog_0'),.9),(620-40,910))
S.alpha_composite(sc(L('ui/pill_balance'),1),(20,30));S.alpha_composite(sc(L('ui/sun'),.55),(26,30));S.alpha_composite(sc(L('ui/btn_pause'),.8),(630,30))
S.alpha_composite(sc(L('ui/shield'),.6),(20,110));S.alpha_composite(sc(L('ui/revive'),.6),(100,110))
out.append(S)
# match3
S=L('match3_bg/bg_board').copy()
tiles=['tile_chili','tile_marigold','tile_mango','tile_leaf','tile_drop','tile_brinjal']
random.seed(3);cs=88;ox=(720-cs*7)//2;oy=300
for r in range(8):
    for c in range(7):
        S.alpha_composite(sc(L('match3/'+('cell_light' if (r+c)%2 else 'cell_dark')),cs/128),(ox+c*cs,oy+r*cs))
        if r>=6 and 1<=c<=5: S.alpha_composite(sc(L('match3/jelly'),cs/128),(ox+c*cs,oy+r*cs))
        if r==3 and c in(0,6): S.alpha_composite(sc(L('match3/crate_2'),cs/128),(ox+c*cs,oy+r*cs));continue
        t=random.choice(tiles); S.alpha_composite(sc(L('match3/'+t),cs*0.86/128),(ox+c*cs+6,oy+r*cs+6))
S.alpha_composite(sc(L('match3/ov_line_h'),cs/128),(ox+3*cs,oy+4*cs));S.alpha_composite(sc(L('match3/sel_ring'),cs/128),(ox+2*cs,oy+5*cs))
S.alpha_composite(sc(L('ui/panel'),3.5).resize((660,180)),(30,70))
for i,t in enumerate(['ui/star','ui/star','ui/star_empty']):S.alpha_composite(sc(L(t),.6),(250+i*70,90))
for i,t in enumerate(['ui/extra_moves','ui/hint','ui/skip_level']):S.alpha_composite(sc(L(t),.85),(170+i*150,1060))
out.append(S)
# cricket
bg=L('cricket_bg/bg_gully');S=Image.new('RGBA',(720,1280),(255,234,184,255))
b=sc(bg,1280/768*0.75); S.alpha_composite(b.crop(((b.width-720)//2,0,(b.width-720)//2+720,b.height)),(0,0))
S.alpha_composite(Image.new('RGBA',(720,1280-b.height),(201,183,156,255)),(0,b.height))
S.alpha_composite(sc(L('cricket/bowl_run_1'),1.0),(470,560))
S.alpha_composite(sc(L('cricket/stumps'),1.1),(70,880));S.alpha_composite(sc(L('cricket/bat_backlift'),1.5),(70,700))
S.alpha_composite(sc(L('cricket/ball'),1.2),(380,760));S.alpha_composite(sc(L('cricket/fielder'),.8),(600,520))
S.alpha_composite(sc(L('cricket/badge_six'),1),(480,180))
out.append(S)
W=Image.new('RGBA',(720*3+40,1280),(255,255,255,255))
for i,s in enumerate(out): W.alpha_composite(s,(i*740,0))
W.convert('RGB').save('/home/claude/pack/mockups.png'); sc(W,.5).convert('RGB').save('/tmp/mock_small.png')
