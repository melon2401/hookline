import numpy as np, cv2
rng=np.random.default_rng(7)
def noise(h,w,s,seed=0,ax=1.0):
    r=np.random.default_rng(seed); g=r.standard_normal((max(3,int(h/s)+3),max(3,int(w/s/ax)+3))).astype(np.float32)
    return cv2.resize(g,(w,h),interpolation=cv2.INTER_CUBIC)
def smooth(e0,e1,x): t=np.clip((x-e0)/(e1-e0),0,1); return t*t*(3-2*t)
def shade(kind,n,leaf=True):
    """continuous-tone fruit: rgb float 0..1 and mask, n x n"""
    y,x=np.mgrid[0:n,0:n].astype(np.float32); x=(x-n/2)/(n/2); y=(y-n/2)/(n/2)
    if kind=='tomato':
        X=x/.90; Y=(y-.06)/.80; a=np.arctan2(Y,X); r=np.sqrt(X*X+Y*Y)
        edge=1+.022*np.cos(5*a+.6)-.07*np.exp(-((a+np.pi/2)/.33)**2)
        q=r/edge
        dark,mid,lite=np.array([.66,.03,.12]),np.array([.95,.17,.10]),np.array([1,.88,.25])
    elif kind=='lemon':
        t=-.52; X=(x*np.cos(t)-y*np.sin(t)); Y=(x*np.sin(t)+y*np.cos(t))
        half=.60*np.sqrt(np.clip(1-(X/.80)**2,0,1))**.95
        nub=.13*np.sqrt(np.clip(1-((np.abs(X)-.78)/.17)**2,0,1))*(np.abs(X)>.6)
        nub=np.where(X>0,nub*1.15,nub*.85)
        h=np.maximum(half,nub); h=cv2.GaussianBlur(h.astype(np.float32),(0,0),n*.012)
        q=np.where(h>.012,np.abs(Y)/np.maximum(h,.012),2); q=np.where(np.abs(X)>.95,2,q)
        q=np.sqrt(np.clip(q,0,4)**2*.80+(X/.95)**2*.20)
        dark,mid,lite=np.array([.86,.42,.05]),np.array([.99,.78,.08]),np.array([1,.99,.72])
    else:
        t=.5; X=(x*np.cos(t)-y*np.sin(t))/.84; Y=(x*np.sin(t)+y*np.cos(t))/.76; a=np.arctan2(Y,X); r=np.sqrt(X*X+Y*Y)
        edge=1+.10*np.exp(-(a/.17)**2); q=r/edge
        dark,mid,lite=np.array([.13,.50,.10]),np.array([.50,.80,.10]),np.array([1,1,.45])
    z=np.sqrt(np.clip(1-q*q,0,1)); mask=smooth(1.012,.988,q)
    zb=cv2.GaussianBlur(z.astype(np.float32),(0,0),n*.012)
    gy,gx=np.gradient(zb*n*.42); nz=1/np.sqrt(gx*gx+gy*gy+1); nx,ny=-gx*nz,-gy*nz
    L=np.array([-.50,-.62,.60]); L/=np.linalg.norm(L)
    d=np.clip(nx*L[0]+ny*L[1]+nz*L[2],0,1); hv=L+np.array([0,0,1]);hv/=np.linalg.norm(hv)
    s=np.clip(nx*hv[0]+ny*hv[1]+nz*hv[2],0,1)**22
    tone=.12+.95*d+.05*noise(n,n,n/26,3)
    rim=smooth(.86,1.0,q)*.62
    c=np.where(tone[...,None]<.62,dark+(mid-dark)*(np.clip(tone/.62,0,1)[...,None]),mid+(lite-mid)*np.clip((tone-.62)/.62,0,1)[...,None]*.55)
    c=c+(np.array([1,.98,.80])-c)*np.clip(s*1.25+rim*smooth(.15,.6,tone),0,1)[...,None]
    if kind=='tomato':
        # calyx: five pointed sepals seen from above-front
        cx,cy=.03,-.60; X=(x-cx); Y=(y-cy)/.62; r=np.sqrt(X*X+Y*Y); a=np.arctan2(Y,X)
        k=5.5; w=np.abs(((a*6/(2*np.pi)+.2)%1)-.5)*2
        star=.10+.36*np.clip(1-w*1.02,0,1)**.85*(1+.18*np.cos(a*2+1))
        m=smooth(.012,-.012,r-star); g=np.array([.20,.48,.10])+(np.array([.80,.92,.25])-np.array([.20,.48,.10]))*np.clip(.35+.9*(-Y*.9-X*.3)+.4*(1-w),0,1)[...,None]
        c=c*(1-m[...,None])+g*m[...,None]; mask=np.maximum(mask,m)
        st=smooth(.012,-.012,np.maximum(np.abs(x-cx-.10*(-(y-cy))**1.0*(y<cy)*1)-.045,np.maximum(y-cy,-(y-cy)-.26)))
        c=c*(1-st[...,None])+np.array([.36,.56,.14])*st[...,None]; mask=np.maximum(mask,st)
    if leaf and kind in('lemon','lime'):
        # one leaf
        ox,oy,th,ln,wd=(.60,-.50,-.25,.40,.17) if kind=='lemon' else (-.62,-.52,-2.55,.36,.16)
        X=(x-ox)*np.cos(-th)-(y-oy)*np.sin(-th)+ln*.6; Y=(x-ox)*np.sin(-th)+(y-oy)*np.cos(-th); u=np.clip(X/ln/1.2,0,1)
        lw=wd*np.sin(np.pi*u**.8)*.9; m=smooth(.01,-.01,np.abs(Y)-lw)*(u>0)*(u<1)
        vein=smooth(.02,.006,np.abs(Y)); g=np.array([.18,.46,.12])+np.array([.45,.42,.12])*np.clip(.5-Y/wd*.8,0,1)[...,None]; g=g+(np.array([.85,.92,.45])-g)*(vein*.7)[...,None]
        c=c*(1-m[...,None])+g*m[...,None]; mask=np.maximum(mask,m)
    return np.clip(c,0,1).astype(np.float32),mask.astype(np.float32)
def halftone(rgb,mask,cell,paper=(1,1,1)):
    """coarse CMYK screens; returns printed rgb and coverage"""
    h,w=mask.shape; y,x=np.mgrid[0:h,0:w].astype(np.float32); paper=np.array(paper,np.float32)
    k=1-rgb.max(2); den=np.maximum(1-k,1e-3); C=(1-rgb[...,0]-k)/den; M=(1-rgb[...,1]-k)/den; Y=(1-rgb[...,2]-k)/den
    out=np.ones((h,w,3),np.float32); inks={'Y':(Y,0,(1,.90,.05)),'M':(M,75,(.91,.10,.33)),'C':(C,15,(.10,.62,.42)),'K':(k*.62,45,(.20,.05,.10))}
    for n,(v,ang,ink) in inks.items():
        v=cv2.GaussianBlur(v,(0,0),cell*.30); t=np.deg2rad(ang); u=(x*np.cos(t)+y*np.sin(t))/cell; q=(-x*np.sin(t)+y*np.cos(t))/cell
        fu,fq=u-np.round(u),q-np.round(q); dist=np.sqrt(fu*fu+fq*fq); r=np.sqrt(np.clip(v,0,1)/np.pi)*1.22
        a=smooth(1.1/cell,-1.1/cell,dist-r)*(v>.015); out*=1-a[...,None]*(1-np.array(ink,np.float32))
    # silhouette breaks into dots at the edge
    t=np.deg2rad(45);u=(x*np.cos(t)+y*np.sin(t))/cell; q=(-x*np.sin(t)+y*np.cos(t))/cell; fu,fq=u-np.round(u),q-np.round(q)
    soft=cv2.GaussianBlur(mask,(0,0),cell*.42); cov=smooth(.44,.60,soft+ .20*(.45-np.sqrt(fu*fu+fq*fq)))
    return out,cov
def crinkle(h,w,scale=1.0,seed=11):
    """embossed crepe-paper relief: signed light value"""
    a=np.zeros((h,w),np.float32)
    for i,(s,am) in enumerate(((3.2,1),(6.5,1.1),(15,.9))):
        s*=scale; wx=noise(h,w,s*7,seed+i*3)*s*2.0; wy=noise(h,w,s*7,seed+i*3+1)*s*2.0
        y,x=np.mgrid[0:h,0:w].astype(np.float32); b=noise(h,w,s,seed+i*3+2,ax=2.1); b=cv2.remap(b,x+wx,y+wy,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT)
        a+=am*np.exp(-(b/.34)**2)
    a=cv2.GaussianBlur(a,(0,0),.55*scale); gy,gx=np.gradient(a); return np.clip(-(gx*.6+gy*.9)*1.5*scale,-1,1)
def emboss(img,h,w,k=.30,scale=1.0,seed=11):
    e=crinkle(h,w,scale,seed)[...,None]*k; return np.clip(np.where(e>0,img+(1-img)*e*1.5,img*(1+e*.9)),0,1)
def place(canvas,kind,cx,cy,d,cell):
    h,w=canvas.shape[:2]; rgb,m=shade(kind,d); x0,y0=int(cx-d/2),int(cy-d/2)
    R=np.ones((h,w,3),np.float32);M=np.zeros((h,w),np.float32); a,b=max(0,x0),max(0,y0); c,e=min(w,x0+d),min(h,y0+d)
    R[b:e,a:c]=rgb[b-y0:e-y0,a-x0:c-x0];M[b:e,a:c]=m[b-y0:e-y0,a-x0:c-x0]
    p,cov=halftone(R,M,cell); return canvas*(1-cov[...,None])+p*cov[...,None]
GREEN=(.56,.76,.20);YEL=(1.0,.80,.13);RED=(.88,.17,.14)
def ground(h,w,c): 
    g=np.ones((h,w,3),np.float32)*np.array(c,np.float32); return g*(1+.045*noise(h,w,90,5)[...,None])
def save(p,img,q=82): cv2.imwrite(p,(np.clip(img,0,1)*255+.5).astype(np.uint8)[...,::-1],[cv2.IMWRITE_WEBP_QUALITY,q] if p.endswith('webp') else [])
def pnoise(n,cells,seed,ax=1):
    r=np.random.default_rng(seed); gy,gx=cells,max(2,int(round(cells/ax))); g=r.standard_normal((gy,gx)).astype(np.float32); p=4
    g=np.pad(g,p,mode='wrap'); H,W=int(round(n*(gy+2*p)/gy)),int(round(n*(gx+2*p)/gx)); b=cv2.resize(g,(W,H),interpolation=cv2.INTER_CUBIC)
    oy,ox=int(round(n*p/gy)),int(round(n*p/gx)); return b[oy:oy+n,ox:ox+n]
def ptile(n,scale=1.0,seed=11):
    a=np.zeros((n,n),np.float32)
    for i,(s,am) in enumerate(((3.2,1),(6.5,1.1),(15,.9))):
        s*=scale; c=max(3,int(n/s/7)); wx=pnoise(n,c,seed+i*3)*s*2; wy=pnoise(n,c,seed+i*3+1)*s*2
        y,x=np.mgrid[0:n,0:n].astype(np.float32); b=pnoise(n,int(n/s),seed+i*3+2,2.1); q=64; b=np.pad(b,q,mode='wrap'); b=cv2.remap(b,x+wx+q,y+wy+q,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT)
        a+=am*np.exp(-(b/.34)**2)
    a=np.pad(a,8,mode='wrap'); a=cv2.GaussianBlur(a,(0,0),.55*scale); gy,gx=np.gradient(a); return np.clip(-(gx*.6+gy*.9)*1.5*scale,-1,1)[8:-8,8:-8]
def tile(c,n,scale,k=.30):
    img=np.ones((n,n,3),np.float32)*np.array(c,np.float32)*(1+.035*pnoise(n,6,5)[...,None]); e=ptile(n,scale)[...,None]*k
    return np.clip(np.where(e>0,img+(1-img)*e*1.5,img*(1+e*.9)),0,1)
def sprite(kind,d,cell,pad=.06,scale=1.0):
    n=int(d*(1+2*pad)); rgb,m=shade(kind,d); o=(n-d)//2; R=np.ones((n,n,3),np.float32);M=np.zeros((n,n),np.float32);R[o:o+d,o:o+d]=rgb;M[o:o+d,o:o+d]=m
    p,cov=halftone(R,M,cell); p=emboss(p,n,n,.26,scale); return np.dstack([p,cov])
def flat(kind,out):
    d=512; rgb,m=shade(kind,d,False); a=np.dstack([rgb*m[...,None],m]); a=cv2.resize(a,(out,out),interpolation=cv2.INTER_AREA); a[...,:3]/=np.maximum(a[...,3:],1e-3); return a
def savea(p,a,q=84): 
    b=(np.clip(a,0,1)*255+.5).astype(np.uint8); cv2.imwrite(p,b[...,[2,1,0,3]],[cv2.IMWRITE_WEBP_QUALITY,q] if p.endswith('webp') else [])
if __name__=='__main__':
    h,w=760,1500; g=ground(h,w,GREEN)
    g=place(g,'lime',260,380,470,9);g=place(g,'lemon',740,380,520,9);g=place(g,'tomato',1230,380,520,9)
    save('test.png',emboss(g,h,w))
    for i,(c,k) in enumerate(((GREEN,'lime'),(YEL,'lemon'),(RED,'tomato'))):
        g=ground(400,640,c); save(f'card{i}.png',emboss(place(g,k,520,250,420,8),400,640))
