"""The producer's four swatches, with the approved path, ferns and fungi retained."""
import io,subprocess
from surfaces import *
from crown import tmp

def retained(asset):
    # Only the already approved worn path, mushroom caps and fern cards.
    raw=subprocess.check_output(['git','show','c4042ee08:map/dev/docs/weapon_refs/fallen_log/LOG1_'+asset])
    return np.asarray(Image.open(io.BytesIO(raw)))

rgb=np.empty((1024,2048,3),np.uint8)
rgb[:448]=skin()
old=retained('0.jpg')
rgb[448:608]=fit(old[448:608,:1024],2048,160)
# Continue worn fibres through the last 0.91 m without a transverse band.
rgb[448:608,2024:]=rgb[448:608,2023:2024]
rgb[608:736]=quilt(moss,2048,128,121,121,17)
rgb[736:]=quilt(split,2048,288,190,176,19)
rgb[852:,1536:]=fit(old[852:1024,768:1024],512,172)
# Use bright and dark portions of the swatches, never an RGB multiplier.
def selected(im,h,w,bright):
    q=height(im)
    candidates=[(q[y:y+h,x:x+w].mean(),x,y) for y in range(0,len(q)-h,7)
                for x in range(0,q.shape[1]-w,7)]
    _,x,y=(max if bright else min)(candidates)
    return im[y:y+h,x:x+w]
rgb[948:,0:1308]=fit(selected(split,85,545,False),1308,76)
rgb[736:852,1548:]=fit(selected(split,86,348,True),500,116)
rgb[852:,1308:1536]=fit(selected(bark,184,237,False),228,172)*.28
n=np.dstack([gradients(rgb),np.ones(rgb.shape[:2])])
normal=np.uint8(127.5+127*n/np.linalg.norm(n,axis=2,keepdims=True))
normal[448:608]=fit(retained('n.jpg')[448:608,:1024],2048,160)

# Cut the producer's hanging fronds along their actual luminance contours.
cards=retained('1.png').copy()
fronds=fit(moss,512,278)
Y,X=np.indices(fronds.shape[:2])
light=height(fronds)
rim=64+136*np.exp(-((X-259)/146)**2)+20*np.cos(X/21)+gaussian_filter(light,5)*.44
mask=np.clip((rim-Y+.95*(light-70))*.14,0,1)
mask*=np.clip((light-20)/27,0,1)*np.clip(np.minimum(X,511-X)/25,0,1)*np.clip((275-Y)/10,0,1)
cards[234:,:,:3]=fronds
cards[234:,:,3]=np.uint8(mask*255)
Image.fromarray(cards).save(out/'LOG1_1.png',optimize=True)
for k,(src,base,quality) in enumerate([('albedo',rgb,87),('normal',normal,80)]):
    atlas=Image.new('RGB',(2048,2048),(128,128,255) if k else (0,0,0))
    atlas.paste(Image.fromarray(base),(0,0))
    for i,pos in enumerate([(1024,1536),(1024,1024),(0,1024)]):
        part=Image.open(tmp/f'{src}{i}.png')
        if i<2:part=part.resize((512,512),Image.Resampling.LANCZOS)
        atlas.paste(part,pos)
    # Ambient occlusion inside the three slots. The exposed grain retains
    # the original albedo. Keep lighting out of the normal texture.
    ribbons=np.empty((1024,512,3),np.uint8)
    for j in range(16):
        x=(j*377)%790
        y=741+(j*23)%113
        crop=base[y:y+77,x:x+574]
        ribbons[j*64:j*64+64]=fit(crop,512,64)
    if not k:
        f=np.arange(512)/512
        for j,lip in enumerate([.32,.575,.545]):
            a=np.clip((f-lip+.24)/.30,0,1)
            zone=ribbons[j*320:(j+1)*320]
            zone[:]=zone*(.23+.77*a*a*(3-2*a))[None,:,None]
    atlas.paste(Image.fromarray(ribbons),(1536,1024))
    atlas.save(out/('LOG1_0.jpg' if not k else 'LOG1_n.jpg'),quality=quality,optimize=True,subsampling=2)
