"""Draws the halftone traffic signal: one lamp lit per level."""
import os
from fruit import *
LAMP={'red':((.50,.02,.08),(.95,.12,.09),(1,.80,.35)),'yellow':((.80,.36,.02),(1,.78,.06),(1,1,.70)),'green':((.05,.38,.10),(.36,.76,.14),(.95,1,.50))}
def rbox(x,y,cx,cy,hw,hh,r):
    qx=np.abs(x-cx)-hw+r; qy=np.abs(y-cy)-hh+r
    return np.sqrt(np.maximum(qx,0)**2+np.maximum(qy,0)**2)+np.minimum(np.maximum(qx,qy),0)-r
def lamp(X,Y,name,lit):
    """X,Y in lamp radii"""
    d,m,l=(np.array(v,np.float32) for v in LAMP[name]); r=np.sqrt(X*X+Y*Y); z=np.sqrt(np.clip(1-r*r,0,1))
    dif=np.clip(-.45*X-.55*Y+.70*z,0,1); sp=np.exp(-(((X+.34)/.26)**2+((Y+.36)/.20)**2))
    if lit:
        t=np.clip(.30+.80*dif,0,1)[...,None]; c=np.where(t<.62,d+(m-d)*t/.62,m+(l-m)*(t-.62)/.38*.75)
        c=c+(l-c)*(smooth(.86,1.0,r)*.55)[...,None]
    else:
        g=np.array([.20,.21,.17],np.float32); c=(g*.75+m*.13)*(.55+.75*dif)[...,None]; sp=sp*.38
    return c+(np.array([1,1,.92])-c)*np.clip(sp*1.15,0,1)[...,None]
def signal(level,h,cell,scale=1.0,tilt=0):
    """transparent sprite, h px tall"""
    pad=int(h*.05); H=h+2*pad; W=int(h*.43)+2*pad; y,x=np.mgrid[0:H,0:W].astype(np.float32); x=(x-W/2)/h; y=(y-H/2)/h
    body=rbox(x,y,0,0,.200,.485,.085); mask=smooth(.003,-.003,body)
    e=np.clip(-body/.030,0,1); light=.5+.5*np.clip((-x*1.2-y*.9)*1.3,-1,1)
    c=np.array([.17,.19,.13],np.float32)*(.75+.55*light)[...,None]; c=c+(np.array([.78,.80,.42],np.float32)*light[...,None]-c)*((1-e)*.75)[...,None]
    R=.128
    for i,n in enumerate(('red','yellow','green')):
        cy=-.315+.315*i; X,Y=x/R,(y-cy)/R; r=np.sqrt(X*X+Y*Y)
        ring=smooth(1.17,1.13,r); c=c*(1-ring[...,None])+np.array([.05,.06,.04])*ring[...,None]
        k=smooth(1.012,.985,r)[...,None]; c=c*(1-k)+lamp(X,Y,n,n==level)*k
        hood=smooth(-.03,.03,r-1.0)*smooth(1.24,1.19,np.sqrt(X*X+((Y+.05)**2)))*smooth(.15,-.25,Y); c=c*(1-hood[...,None])+np.array([.10,.11,.08])*hood[...,None]
    rgb=np.clip(c,0,1).astype(np.float32); p,cov=halftone(rgb,mask.astype(np.float32),cell); p=emboss(p,H,W,.26,scale); return np.dstack([p,cov])
def mark(level,out):
    """small and plain: yellow with an exclamation mark, red with a bar, so colour is not the only clue"""
    n=512; y,x=np.mgrid[0:n,0:n].astype(np.float32); x=(x-n/2)/(n/2*.96); y=(y-n/2)/(n/2*.96)
    c=np.clip(lamp(x,y,level,True)*.72+np.array(LAMP[level][1])*.28,0,1).astype(np.float32); m=smooth(1.0,.985,np.sqrt(x*x+y*y))
    if level=='yellow': g=np.minimum(rbox(x,y,0,-.17,.125,.40,.11),np.sqrt(x*x+(y-.53)**2)-.15); ink=np.array([.16,.09,0])
    else: g=rbox(x,y,0,0,.58,.17,.05); ink=np.array([1,1,1])
    if level!='green': k=smooth(.012,-.012,g)[...,None]; c=c*(1-k)+ink*k
    a=np.dstack([c*m[...,None],m]).astype(np.float32); a=cv2.resize(a,(out,out),interpolation=cv2.INTER_AREA); a[...,:3]/=np.maximum(a[...,3:],1e-3); return a
if __name__=='__main__':
    ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));A=ROOT+'/assets/ui';S=ROOT+'/docs/img'
    for n,c in(('green',GREEN),('yellow',YEL),('red',(.79,.115,.105))):
        save(f'{A}/{n}.webp',tile(c,480,1.0,.22),62); save(f'{S}/{n}.webp',tile(c,1000,1.35,.28),60)
        savea(f'{A}/signal-{n}.webp',signal(n,360,6),82); savea(f'{S}/signal-{n}.webp',signal(n,1300,13,1.35),80)
        if n!='green': savea(f'{A}/mark-{n}.png',mark(n,36))
    for k in(16,32,48): savea(f'{ROOT}/assets/icon-{k}.png',mark('red',k))
    s=signal('red',620,17,1.0); h,w=s.shape[:2]; sq=np.zeros((h,h,4),np.float32); sq[:,(h-w)//2:(h-w)//2+w]=s; savea(f'{ROOT}/assets/icon-128.png',cv2.resize(sq,(128,128),interpolation=cv2.INTER_AREA))
