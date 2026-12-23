"""Continuous rest-space deformation shared by all three root meshes."""
import numpy as np

def strain(p):
    x,y,z=np.moveaxis(p,-1,0)
    a=np.arctan2(y+1.9,z)
    # Stagger the cambium along the circumference. Keep the hollow, antlers
    # and all points above the walk unchanged.
    crown=np.clip((-y-.07)/.98,0,1)
    crown=crown*crown*(3-2*crown)
    t=np.maximum(x+22.32,0)
    w=crown*np.minimum(1,t/.52)
    rib=.5+.5*np.cos(9*a+.83*np.sin(3*a+1.6)+.76*np.sin(t*1.92+4*a))
    stretch=.91+.46*rib+.15*np.sin(a*4+2.1)+.13*np.clip(-z,0,1)
    dx=t*w*stretch
    X=x+dx
    # Pull the outer shoulder in as the ridges travel down the shaft.
    f=w*np.clip(t/1.6,0,1)
    R=np.hypot(z,y+1.9)
    dr=f*(-.54+.38*rib+.08*np.sin(5*a+1.4*t))-.008*dx
    radial=np.clip((R-1.0)/.6,0,1)
    Y=y+dr*np.sin(a)*radial
    Z=z+dr*np.cos(a)*radial
    # Turn the exposed buttresses back toward the trunk grain.
    turn=.151*np.sin((X+22.32)*1.06+.86*np.sin(a*3))*f
    Y,Z=(Y+1.9)*np.cos(turn)+Z*np.sin(turn)-1.9,Z*np.cos(turn)-(Y+1.9)*np.sin(turn)
    return np.stack((X,Y,Z),axis=-1)

def opening(p):
    """Lift the upper rim and part the wood around the aperture only."""
    x,y,z=np.moveaxis(p,-1,0)
    q=-x-22
    # Compact support keeps the playable interval and the extended roots fixed.
    w=np.clip((q-.4)*1.1,0,1)*np.exp(-((q-2.55)/1.35)**2-((y+.62)/1.)**2-(z/1.84)**4)
    return np.stack((x,y+.16*w,z+.13*w*np.tanh(2*z)),axis=-1)

def shape(p):return opening(strain(p))
