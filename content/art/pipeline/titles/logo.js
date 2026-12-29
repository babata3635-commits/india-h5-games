// 统一标题牌：两行弧形立体字 + 主角小物件 + 青绿丝带（印地语名）。按 720 设计宽画，输出裁成 600×270。
// em = [图集帧, 左(-1)/右(1), 高度, 角度]；LAMP / TUBE 是拼出来的油灯和瓶子。
const THEME={
 qila:{w:['Qila','Guard'],hi:'क़िला गार्ड',a:['#fffdf0','#ffe9b0','#f3b64a'],b:['#ffe27a','#ffb21f','#e0660f'],em:[['qila/w_cannon_7',-1,118],['qila/w_archer_7',1,118]]},
 bagh:{w:['Bagh','Bachao'],hi:'बाग़ बचाओ',a:['#fffdf0','#dff7b0','#7cc34a'],b:['#ffe27a','#ffb21f','#e0660f'],em:[['bagh/p_kaddu_5',-1,112],['bagh/p_mirchi_5',1,112]]},
 jet:{w:['Jugaad','Jet'],hi:'जुगाड़ जेट',a:['#fffdf0','#dff2ff','#8cc6f2'],b:['#ffe27a','#ffb21f','#e0660f'],em:[['jet/jet',1,120,28]]},
 sadak:{w:['Sadak','Rush'],hi:'सड़क रश',a:['#fffdf0','#ffe9b0','#f3b64a'],b:['#ff9a6a','#f2542d','#b3202a'],em:[['sadak/bike0_l',1,118,8]]},
 kancha:{w:['Kancha','Blast'],hi:'कंचा ब्लास्ट',a:['#fffdf0','#e8dcff','#b79af0'],b:['#ffe27a','#ffb21f','#e0660f'],em:[['kancha/marble_1',-1,72],['kancha/sling',1,112,10]]},
 jod:{w:['Laddu','Jod'],hi:'लड्डू जोड़',a:['#fffdf0','#ffe9b0','#f3b64a'],b:['#ff9ac0','#e84a7f','#a81f58'],em:[['jod/t_3',-1,98,-10],['jod/t_12',1,98,10]]},
 goti:{w:['Goti','Raja'],hi:'गोटी राजा',a:['#fffdf0','#ffe9b0','#f3b64a'],b:['#ffe27a','#ffb21f','#e0660f'],em:[['goti/die_5',-1,92,-12],['goti/crown',1,100,10]]},
 bhoot:{w:['Bhoot','Bhagao'],hi:'भूत भगाओ',a:['#fffdf0','#dcf7ff','#8fd0ea'],b:['#ffe27a','#ffb21f','#e0660f'],em:[['bhoot/g_chhota',1,112,8]]},
 carrom:{w:['Carrom','Adda'],hi:'कैरम अड्डा',a:['#fffdf0','#ffe9b0','#f3b64a'],b:['#ffe27a','#ffb21f','#e0660f'],em:[['carrom/striker',-1,92],['carrom/c_queen',1,78]]},
 diya:{w:['Diya','Glow'],hi:'दीया ग्लो',a:['#fffdf0','#ffe9b0','#f3b64a'],b:['#ffe27a','#ff9f1c','#d9480f'],em:[['LAMP',-1,120],['LAMP',1,120]]},
 rang:{w:['Rang','Sort'],hi:'रंग सॉर्ट',a:['#ffb3cf','#e84a7f','#a81f58'],b:['#ffe27a','#ffb21f','#e0660f'],em:[['TUBE',-1,150,-12],['TUBE2',1,150,12]]},
 blocks:{w:['Rangoli','Blocks'],hi:'रंगोली ब्लॉक्स',a:['#ffb3cf','#e84a7f','#a81f58'],b:['#ffe27a','#ffb21f','#e0660f'],em:[['blocks/block_5',-1,84,-12],['blocks/block_4',1,84,12]]},
 chakka:{w:['Chakka','Champs'],hi:'छक्का चैंप्स',a:['#fffdf0','#ffe9b0','#f3b64a'],b:['#ffe27a','#ffb21f','#e0660f'],em:[['chakka/stumps',-1,112,-6],['chakka/ball',1,78]]},
};
const INK='#1D2B53';let U=0;
const cv=document.createElement('canvas').getContext('2d');
function tw(s,fs){cv.font=`800 ${fs}px Baloo`;return cv.measureText(s).width}
function word(s,y,fs,g,arc){const id='w'+(U++);const W=560;
 const path=`M${360-W/2} ${y+arc} Q360 ${y-arc} ${360+W/2} ${y+arc}`;
 const t=(attr,dy=0)=>`<text transform="translate(0 ${dy})" font-family="Baloo" font-weight="800" font-size="${fs}" text-anchor="middle" ${attr}><textPath href="#${id}p" startOffset="50%">${s}</textPath></text>`;
 let o=`<defs><path id="${id}p" d="${path}"/><linearGradient id="${id}g" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${y-fs*.62}" y2="${y+4}"><stop offset="0" stop-color="${g[0]}"/><stop offset=".45" stop-color="${g[1]}"/><stop offset="1" stop-color="${g[2]}"/></linearGradient><clipPath id="${id}c"><path d="M0 ${y-fs} H720 V${y-fs*.36} Q360 ${y-fs*.52} 0 ${y-fs*.36}Z"/></clipPath></defs>`;
 const j='stroke-linejoin="round"';
 for(let k=11;k>=0;k-=2)o+=t(`fill="${INK}" stroke="${k>2?'#101a3c':INK}" stroke-width="24" ${j}`,k);
 o+=t(`fill="${g[2]}" stroke="#fff6d8" stroke-width="7" ${j} opacity=".95"`);
 o+=t(`fill="${g[2]}"`,3)+t(`fill="url(#${id}g)"`);
 o+=`<g clip-path="url(#${id}c)">${t('fill="#fff" opacity=".42"')}</g>`;
 return o}
function lamp(x,y,s){return `<image href="fr/diya/diya_on.png" x="${x-62*s}" y="${y-50*s}" width="${124*s}" height="${100*s}"/>`} // 火苗不烤，游戏里用会动的
function tube(x,y,s,cols,o={}){const L=cols.map((c,k)=>`<image href="fr/rang/${k?'layer':'layerb'}_${c}.png" x="-44" y="${109-60*k-30}" width="88" height="60"/>`).join('');
 return `<g transform="translate(${x} ${y}) rotate(${o.r||0}) scale(${s})" ${o.op?`opacity="${o.op}"`:''}><image href="fr/rang/tube_back.png" x="-60" y="-150" width="120" height="300"/>${L}<image href="fr/rang/tube_front.png" x="-60" y="-150" width="120" height="300"/>${o.done?`<image href="fr/rang/tube_done.png" x="-60" y="-150" width="120" height="300"/>`:''}</g>`}
function logo(k,dy=0){const T=THEME[k];const fs=108;const y1=196,y2=292;
 const w=Math.max(tw(T.w[0],fs),tw(T.w[1],fs));let o='';
 const f=Math.min(1,440/w)*fs;const half=Math.min(w,440)/2;
 for(const [src,side,h,r=0] of T.em){const x=360+side*Math.min(half+62,290),y=236;
  o+=`<ellipse cx="${x}" cy="${y+h*.5}" rx="${h*.36}" ry="7" fill="#101a3c" opacity=".28"/>`;
  if(src=='LAMP')o+=lamp(x,y+30,.95);else if(src.startsWith('TUBE'))o+=tube(x,y,.56,src=='TUBE'?[1,6,3]:[4,2,5],{r});
  else o+=`<image href="fr/${src}.png" x="${x-h/2}" y="${y-h/2}" width="${h}" height="${h}" transform="rotate(${r} ${x} ${y})" preserveAspectRatio="xMidYMid meet"/>`}
 o+=`<g transform="rotate(-2 360 240)">${word(T.w[0],y1,f,T.a,12)}${word(T.w[1],y2,f,T.b,12)}</g>`;
 // 丝带
 const rw=Math.max(170,tw(T.hi,30)*1.0+70)/2,ry=316;
 o+=`<g stroke="${INK}" stroke-width="4" stroke-linejoin="round"><path d="M${360-rw+14} ${ry+8} l-44 0 l14 19 l-14 19 l52 0Z M${360+rw-14} ${ry+8} l44 0 l-14 19 l14 19 l-52 0Z" fill="#12756d"/><path d="M${360-rw} ${ry} Q360 ${ry-7} ${360+rw} ${ry} L${360+rw} ${ry+40} Q360 ${ry+33} ${360-rw} ${ry+40}Z" fill="url(#rb)"/></g><path d="M${360-rw+8} ${ry+5} Q360 ${ry-2} ${360+rw-8} ${ry+5}" stroke="#fff" stroke-width="3" opacity=".45" fill="none"/><text x="360" y="${ry+28}" text-anchor="middle" font-family="Baloo" font-weight="700" font-size="28" fill="#fff">${T.hi}</text>`;
 return `<g transform="translate(0 ${dy})">${o}</g>`}
const DEFS=`<defs><linearGradient id="rb" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#3fd0c0"/><stop offset="1" stop-color="#1a8f85"/></linearGradient></defs>`;
