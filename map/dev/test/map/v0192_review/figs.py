from PIL import Image,ImageFont,ImageDraw
import numpy as np
F='/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
def montage(name,title,sub,items):
 o=Image.new('RGB',(1610,1250),'#f6f4ef');d=ImageDraw.Draw(o)
 def txt(x,y,t,n=25,c='#142d40'):d.text((x,y),t,fill=c,font=ImageFont.truetype(F,n,index=3))
 txt(20,6,title,36);txt(20,61,sub,22)
 for j,(s,im) in enumerate(items):
  x=20+j%2*790;y=107+j//2*570;txt(x,y,s,23);o.paste(im,(x,y+40))
 o.save(name,quality=94)
a,b=[np.array(Image.open('full'+k+'.png').convert('RGB')).astype(float) for k in ['foot','without']];d=np.abs(a-b);print(d.max(),d.mean(),(d.max(2)>3).mean(),np.percentile(d,[90,95,99]))
montage('water.jpg','惠斯崖  /  水幕與落水點','a7deb216a   •   實際地形高度、河面與瀑布著色器。地表用素色材質，光照固定，省略周遭岩壁模型、植被與後製。',[(s,Image.open('full'+k+'.png').convert('RGB')) for s,k in [('白天  (594, 830)   高 17 m','day'),('夜色係數 1   同機位','night'),('低潮  (580, 853)   高 10 m','low'),('高潮   同機位','high')]])
montage('mirror.jpg','整面倒影  /  固定鏡頭、同一時刻','(580, 853)   •   鏡面高 4.493 m，水面與瀑布使用本版著色器。下排左圖只把 RGB 的絕對差放大 10 倍，右圖另取側拍。',[('關閉平面反射，保留畫面空間反射',Image.fromarray(b.astype('uint8'))),('開啟平面反射',Image.fromarray(a.astype('uint8'))),('差異 × 10',Image.fromarray(np.clip(d*10,0,255).astype('uint8'))),('側拍  (545, 866)   取到的鏡面高 14.073 m',Image.open('fullside.png').convert('RGB'))])
