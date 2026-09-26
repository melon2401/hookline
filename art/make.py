from fruit import *
import os
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));A=ROOT+'/assets/ui';S=ROOT+'/docs/img'
for d in(A,S): os.makedirs(d,exist_ok=True)
for n,c in(('green',GREEN),('yellow',YEL),('red',(.79,.115,.105))):
    save(f'{A}/{n}.webp',tile(c,480,1.0,.22),62); save(f'{S}/{n}.webp',tile(c,1000,1.35,.28),60)
for k in('lime','lemon','tomato'):
    savea(f'{A}/{k}.webp',sprite(k,300,7),80); savea(f'{A}/{k}-mark.png',flat(k,36)); savea(f'{S}/{k}.webp',sprite(k,900,13,scale=1.35),80)
for n in(16,32,48,128): savea(f'{ROOT}/assets/icon-{n}.png',flat('tomato',n) if n<100 else cv2.resize(sprite('tomato',512,20,.02),(128,128),interpolation=cv2.INTER_AREA))
