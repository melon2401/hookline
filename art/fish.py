"""Draws three halftone fish: an ordinary one, a pufferfish and an anglerfish."""
import os
from fruit import *
W,H=1500,1060
Yg,Xg=np.mgrid[0:H,0:W].astype(np.float32); Xg=(Xg-W/2)/(W/2); Yg=(Yg-H/2)/(W/2)
def px(p): return np.round((np.array(p,np.float32)*(W/2)+np.array([W/2,H/2]))*16).astype(np.int32)
def curve(pts,closed=True,n=24):
    p=np.array(pts,np.float32); N=len(p); out=[]
    for i in range(N if closed else N-1):
        a,b,c,d=(p[(i+k)%N] if closed else p[min(max(i+k,0),N-1)] for k in(-1,0,1,2)); t=np.linspace(0,1,n,endpoint=False)[:,None]
        out.append(.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t**3))
    return np.concatenate(out+([] if closed else [p[-1:]]))
def fill(poly):
    m=np.zeros((H,W),np.uint8); cv2.fillPoly(m,[px(poly)],255,cv2.LINE_AA,4); return m.astype(np.float32)/255
def stroke(poly,w,taper=None):
    m=np.zeros((H,W),np.uint8); q=px(poly)
    if taper is None: cv2.polylines(m,[q],False,255,max(1,int(w*W/2)),cv2.LINE_AA,4)
    else:
        for i in range(len(q)-1):
            k=1+(taper-1)*i/(len(q)-1); cv2.line(m,tuple(int(v) for v in q[i]),tuple(int(v) for v in q[i+1]),255,max(1,int(w*k*W/2)),cv2.LINE_AA,4)
    return m.astype(np.float32)/255
def inflate(m,r):
    d=cv2.distanceTransform((m>.5).astype(np.uint8),cv2.DIST_L2,5)/(W/2); t=np.clip(d/r,0,1); z=np.sqrt(np.clip(1-(1-t)**2,0,1))*r
    return cv2.GaussianBlur(z,(0,0),W*.006)
Lt=np.array([-.42,-.68,.60]);Lt/=np.linalg.norm(Lt)
def light(z,bump=None,k=1.0,gloss=26):
    h=z*(W/2)*k
    if bump is not None: h=h+bump
    gy,gx=np.gradient(h); n=1/np.sqrt(gx*gx+gy*gy+1); d=np.clip((-gx*Lt[0]-gy*Lt[1]+Lt[2])*n,0,1); hv=Lt+np.array([0,0,1]);hv/=np.linalg.norm(hv)
    return d,np.clip((-gx*hv[0]-gy*hv[1]+hv[2])*n,0,1)**gloss
class Sheet:
    def __init__(s): s.c=np.ones((H,W,3),np.float32); s.m=np.zeros((H,W),np.float32)
    def put(s,m,c): s.c=s.c*(1-m[...,None])+np.clip(c,0,1)*m[...,None]; s.m=np.maximum(s.m,m)
    def body(s,m,alb,r,bump=None,k=1.0,gloss=26,shine=.8,amb=.26,rim=.35):
        z=inflate(m,r); d,sp=light(z,bump,k,gloss); e=1-np.clip(z/(r*.55),0,1)
        c=alb*(amb+.95*d)[...,None]; up=np.clip(.5-Yg*1.6,0,1); c=c+(np.array([1,.96,.55])-c)*(rim*e*e*up)[...,None]; c=c+(np.array([1,1,.90])-c)*np.clip(sp*shine,0,1)[...,None]; s.put(m,c.astype(np.float32))
def mix(a,b,t): return np.array(a,np.float32)+(np.array(b,np.float32)-np.array(a,np.float32))*np.clip(t,0,1)[...,None]
def rays(cx,cy,n,ph=0,sharp=1.6):
    a=np.arctan2(Yg-cy,Xg-cx); return np.abs(np.cos(a*n+ph))**sharp
def eye(s,x,y,r,iris,pupil=.52,glow=0):
    R=np.sqrt((Xg-x)**2+(Yg-y)**2)/r; m=smooth(1.02,.97,R)
    c=mix(iris,(.10,.05,.02),smooth(.72,1.0,R)); c=c*(1-smooth(pupil+.04,pupil-.04,R))[...,None]+np.array([.03,.02,.02])*smooth(pupil+.04,pupil-.04,R)[...,None]
    g=smooth(.24,.14,np.sqrt((Xg-x+r*.30)**2+(Yg-y+r*.34)**2)/r); c=c+(1-c)*g[...,None]; s.put(m,c.astype(np.float32))
def scales(sz,x0,x1):
    u=(Xg)/sz; v=(Yg)/(sz*.62); row=np.floor(v); best=np.zeros((H,W),np.float32)
    uu=u+.5*(row%2); fx=uu-np.floor(uu)-.5; fy=v-row
    d=np.sqrt(fx**2+((fy-.0)*.62)**2); edge=np.exp(-((d-.50)/.075)**2)
    return edge*smooth(x0,x0+.10,Xg)*smooth(x1,x1-.12,Xg)
def common():
    s=Sheet()
    tail=curve([(.50,-.05),(.66,-.13),(.80,-.29),(.93,-.36),(.88,-.17),(.82,0),(.88,.18),(.94,.38),(.80,.30),(.66,.13),(.50,.06)])
    dorsal=curve([(-.30,-.27),(-.18,-.45),(-.02,-.52),(.14,-.46),(.28,-.36),(.44,-.27),(.40,-.12),(0,-.18)])
    anal=curve([(.10,.24),(.16,.40),(.28,.44),(.36,.30),(.44,.16),(.30,.12)]); pelvic=curve([(-.20,.26),(-.12,.42),(.00,.46),(.02,.32),(-.04,.22)])
    for f,cx,cy,n in((tail,.42,0,34),(dorsal,.05,.35,40),(anal,.16,.02,34),(pelvic,-.20,.10,30)):
        m=fill(f); r=rays(cx,cy,n); alb=mix((.30,.52,.10),(.80,.90,.22),r); s.body(m,alb,.06,bump=r*3.0,k=.5,shine=.25,rim=.5)
    b=curve([(-.80,.035),(-.70,-.09),(-.52,-.22),(-.28,-.305),(0,-.31),(.28,-.225),(.48,-.10),(.58,-.055),(.60,.055),(.48,.10),(.26,.225),(0,.305),(-.28,.30),(-.52,.215),(-.70,.12)]); m=fill(b)
    sc=scales(.072,-.36,.60); t=(Yg+.31)/.62; alb=mix((.20,.52,.10),(.52,.82,.16),t*1.9); alb=alb+(np.array([.98,.98,.55])-alb)*np.clip((t-.52)*2.3,0,1)[...,None]
    alb=alb*(1-.38*sc)[...,None]; s.body(m,alb,.30,bump=-sc*5.5,shine=.75)
    lat=stroke(curve([(-.36,-.05),(-.1,-.09),(.2,-.05),(.56,.0)],False),.007)*m; s.put(lat*.55,np.ones((H,W,3),np.float32)*np.array([.12,.34,.08]))
    g=stroke(curve([(-.42,-.22),(-.345,-.10),(-.335,.04),(-.40,.20)],False),.016)*m; s.put(g*.85,np.ones((H,W,3),np.float32)*np.array([.10,.30,.06]))
    mo=stroke(curve([(-.795,.045),(-.73,.066),(-.67,.060)],False),.010)*m; s.put(mo,np.ones((H,W,3),np.float32)*np.array([.10,.22,.05]))
    pf=curve([(-.30,.05),(-.17,-.01),(-.02,.03),(.05,.12),(-.06,.17),(-.20,.15)]); r=rays(-.36,.07,46); s.body(fill(pf),mix((.40,.62,.10),(.92,.96,.34),r),.05,bump=r*3,k=.6,shine=.3,rim=.6)
    eye(s,-.585,-.045,.056,(1,.86,.20)); return s
def puffer():
    s=Sheet(); C=(-.06,.02); R=.47
    tail=curve([(.38,-.04),(.52,-.10),(.68,-.17),(.73,-.02),(.70,.15),(.52,.10),(.38,.07)]); dors=curve([(.18,-.36),(.28,-.50),(.42,-.52),(.43,-.38),(.36,-.24)]); an=curve([(.20,.38),(.32,.50),(.44,.48),(.42,.34),(.34,.24)])
    for f,cx,cy,n in((tail,.28,0,30),(dors,.14,-.18,30),(an,.14,.18,30)): r=rays(cx,cy,n); s.body(fill(f),mix((.80,.40,.04),(1,.86,.22),r),.05,bump=r*3,k=.5,shine=.2,rim=.5)
    body=curve([(C[0]+R*np.cos(a)*1.02*(1+.05*np.cos(a)),C[1]+R*np.sin(a)*.98) for a in np.linspace(0,2*np.pi,20,endpoint=False)]); m=fill(body)
    # spines around the edge, behind the body
    for i in range(46):
        a=2*np.pi*i/46+.05*np.sin(i*7.1); 
        if abs((a+np.pi)%(2*np.pi)-np.pi)<.20 or abs(a-np.pi)<.13: continue
        o=np.array([np.cos(a),np.sin(a)]); q=np.array([-o[1],o[0]]); b0=np.array(C)+o*np.array([R*1.02,R*.98])*.97; l=.085+.022*np.sin(i*3.3)
        s.body(fill([b0+q*.019,b0+o*l+np.array([.012,.004]),b0-q*.019]),mix((.90,.58,.10),(1,.96,.66),np.full((H,W),.7,np.float32)),.02,shine=.2)
    t=(Yg-C[1]+R)/(2*R); alb=mix((.86,.50,.05),(1,.80,.10),t*2.0); alb=alb+(np.array([1,.95,.60])-alb)*smooth(.50,.70,t+.03*np.sin(Xg*18))[...,None]
    rg=np.random.default_rng(4); sp=np.zeros((H,W),np.float32)
    for _ in range(70):
        a,rr=rg.uniform(np.pi*1.02,np.pi*1.98),R*np.sqrt(rg.uniform(.02,.86)); x,y=C[0]+rr*np.cos(a),C[1]+rr*np.sin(a)
        if (x+.31)**2+(y+.12)**2<.13**2: continue
        sp=np.maximum(sp,smooth(1.1,.85,np.sqrt(((Xg-x)/rg.uniform(.018,.042))**2+((Yg-y)/rg.uniform(.016,.034))**2)))
    alb=alb*(1-.68*sp[...,None])+np.array([.45,.18,.02])*.68*sp[...,None]
    s.body(m,alb.astype(np.float32),.47,shine=.85,gloss=20,amb=.40)
    # short spines lying on the skin
    for i in range(6):
        for j in range(13):
            u=-.80+i*.32+(.16 if j%2 else 0); v=-.84+j*.14
            if u*u+v*v>.80: continue
            x,y=C[0]+u*R,C[1]+v*R
            if (x+.31)**2+(y+.12)**2<.125**2 or (x<-.40 and abs(y-.03)<.10): continue
            o=np.array([u*.9+.25,v*.9+.02]); o=o/max(.3,np.linalg.norm(o)); q=np.array([-o[1],o[0]]); b0=np.array([x,y]); l=.030+.045*np.hypot(u,v)
            sh=fill([b0+q*.011+.007,b0+o*l+.010,b0-q*.011+.007]); s.put(sh*.45,np.ones((H,W,3),np.float32)*np.array([.45,.20,.02]))
            s.put(fill([b0+q*.011,b0+o*l,b0-q*.011]),np.ones((H,W,3),np.float32)*np.array([1,.96,.70]))
    pf=curve([(.02,.02),(.13,-.09),(.25,-.10),(.29,.02),(.24,.13),(.12,.12)]); r=rays(-.04,.03,40); s.body(fill(pf),mix((.86,.46,.04),(1,.90,.30),r),.05,bump=r*3,k=.6,shine=.3,rim=.6)
    lip=curve([(-.575,-.030),(-.52,-.055),(-.485,-.01),(-.485,.055),(-.52,.095),(-.575,.075),(-.592,.024)]); s.body(fill(lip),mix((.95,.62,.18),(1,.84,.44),t),.04,shine=.4)
    s.put(fill(curve([(-.588,.018),(-.55,.004),(-.522,.024),(-.55,.045),(-.588,.034)])),np.ones((H,W,3),np.float32)*np.array([.22,.06,.02])); 
    eye(s,-.31,-.12,.088,(1,.93,.52),.50); return s
def angler():
    s=Sheet(); dark=np.ones((H,W,3),np.float32)
    rough=noise(H,W,11,31)*1.4+noise(H,W,26,32)*2.6; blot=noise(H,W,60,33)
    skin=lambda k=1.0: np.clip(mix((.34,.05,.09),(.74,.17,.10),.5+.30*blot-.55*Yg)*k,0,1)
    tail=curve([(.52,-.02),(.66,-.12),(.80,-.25),(.84,-.17),(.93,-.13),(.88,-.03),(.95,.05),(.87,.11),(.86,.23),(.76,.20),(.64,.13),(.52,.10)])
    dor=curve([(.16,-.30),(.26,-.46),(.32,-.42),(.39,-.47),(.43,-.38),(.51,-.36),(.52,-.24),(.44,-.12)]); an=curve([(.24,.34),(.36,.45),(.41,.40),(.49,.42),(.51,.31),(.56,.25),(.46,.16)])
    for f,cx,cy,n in((tail,.40,.03,26),(dor,.18,-.02,30),(an,.22,.10,30)): r=rays(cx,cy,n,0,2.2); s.body(fill(f),mix((.30,.04,.07),(.92,.36,.12),r),.05,bump=r*5,k=.5,shine=.2,rim=.6)
    # body and upper head; lower jaw is its own piece so the mouth can gape
    b=curve([(-.52,-.13),(-.44,-.26),(-.28,-.37),(-.06,-.42),(.18,-.36),(.40,-.20),(.56,-.06),(.58,.08),(.44,.22),(.22,.37),(-.04,.44),(-.24,.42),(-.30,.24),(-.16,.08),(-.20,-.02),(-.36,-.08)])
    # inside of the mouth
    s.put(fill(curve([(-.50,-.12),(-.30,-.10),(-.10,-.02),(-.02,.12),(-.12,.30),(-.36,.36),(-.58,.24),(-.56,.10),(-.44,.02)])),mix((.10,.01,.03),(.30,.03,.05),(Xg+.5)*1.3))
    def teeth(base,n,l0,l1,up,seed):
        c=curve(base,False,40); rg=np.random.default_rng(seed)
        for i in range(n):
            t=(i+.5)/n; j=int(t*(len(c)-2)); p0=c[j]; tan=c[j+1]-c[j]; tan/=np.linalg.norm(tan)+1e-6; nrm=np.array([-tan[1],tan[0]]); nrm*=np.sign(nrm[1])*(-1 if up else 1)
            l=(l0+(l1-l0)*np.sin(np.pi*min(1,t*1.15)))*rg.uniform(.62,1.12); w=.0125+.05*l*.35; bend=tan*l*(.16 if up else .10)
            m=fill(curve([p0-tan*w-nrm*.012,p0-tan*w*.55+nrm*l*.5+bend*.3,p0+nrm*l+bend,p0+tan*w*.55+nrm*l*.5+bend*.3,p0+tan*w-nrm*.012]))
            s.body(m,mix((.96,.80,.48),(1,1,.86),np.full((H,W),.65,np.float32)),.02,shine=.5,amb=.45)
    teeth([(-.50,-.115),(-.36,-.075),(-.21,-.015),(-.125,.09)],11,.08,.19,False,2)
    s.body(fill(b),skin(),.40,bump=rough,shine=.45,gloss=16,rim=.95)
    teeth([(-.665,.115),(-.56,.215),(-.40,.275),(-.24,.255)],11,.09,.25,True,5)
    jaw=curve([(-.70,.09),(-.665,.13),(-.56,.215),(-.40,.275),(-.24,.25),(-.10,.15),(-.02,.22),(-.02,.40),(-.16,.465),(-.36,.46),(-.55,.385),(-.67,.26),(-.715,.16)]); s.body(fill(jaw),skin(1.06),.16,bump=rough,shine=.5,gloss=16)
    s.put(stroke(curve([(-.10,.17),(.0,.24),(.02,.36)],False),.012)*.5,dark*np.array([.16,.02,.04]))
    pf=curve([(.12,.06),(.24,-.03),(.36,-.01),(.35,.06),(.40,.12),(.32,.17),(.30,.24),(.18,.20)]); r=rays(.05,.09,30,0,2.2); s.body(fill(pf),mix((.42,.06,.08),(1,.46,.14),r),.05,bump=r*5,k=.6,shine=.25,rim=.7)
    for x,y,q in((.02,-.30,.022),(.12,-.24,.016),(-.06,-.22,.014),(.22,-.17,.02),(.30,-.06,.014),(.10,-.12,.013)): s.body(smooth(1.05,.9,np.sqrt(((Xg-x)/q)**2+((Yg-y)/q)**2)),skin(1.35),q,shine=.7)
    brow=curve([(-.40,-.235),(-.31,-.285),(-.20,-.275),(-.17,-.225),(-.27,-.235)]); eye(s,-.292,-.205,.050,(1,.93,.45),.36); s.body(fill(brow),skin(1.0),.03,bump=rough*.5,shine=.4)
    # the lure: a rod growing out of the forehead with a light on the end
    rod=curve([(-.22,-.345),(-.27,-.50),(-.40,-.605),(-.56,-.60),(-.655,-.50),(-.67,-.415)],False,30); s.body(stroke(rod,.024,.45),skin(1.5),.012,shine=.5,rim=.8)
    lx,ly=-.672,-.345; R=np.sqrt((Xg-lx)**2+(Yg-ly)**2)
    s.lure=(lx,ly,R); s.put(smooth(.078,.070,R),mix((1,1,.86),(1,.70,.08),(R/.075)**2.2))
    return s
def finish(s,cell,scale,glow=False):
    c,m=s.c,s.m
    if glow:
        R=s.lure[2]; g=np.exp(-(R/.115)**2)*.95; near=smooth(.074,.080,R)
        c=c+(np.array([1,.80,.16])-c)*(g*near*m*.75)[...,None]; out=np.exp(-(np.maximum(R-.07,0)/.060)**1.3)*.80*(1-m)
        c=np.where((m<.02)[...,None],np.array([1,.88,.24]),c); m=np.maximum(m,out)
    p,cov=halftone(np.clip(c,0,1).astype(np.float32),m.astype(np.float32),cell); 
    return np.dstack([emboss(p,H,W,.24,scale),cov])
def trim(a,pad=14):
    ys,xs=np.where(a[...,3]>.02); return a[max(0,ys.min()-pad):ys.max()+pad,max(0,xs.min()-pad):xs.max()+pad]
if __name__=='__main__':
    ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    for n,f in(('green',common),('yellow',puffer),('red',angler)):
        s=f(); a=trim(finish(s,12,1.35,n=='red')); savea(f'{ROOT}/docs/img/fish-{n}.webp',a,80)
        k=330/a.shape[1]; small=trim(finish(s,24,2.6,n=='red')); savea(f'{ROOT}/assets/ui/fish-{n}.webp',cv2.resize(small,(400,int(400*small.shape[0]/small.shape[1])),interpolation=cv2.INTER_AREA),84)
