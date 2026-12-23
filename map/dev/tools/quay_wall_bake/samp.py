import cv2,numpy as np
r=cv2.imdecode(np.fromfile('/home/claude/fixwork/show/art/碼頭岸牆_定稿圖.png',np.uint8),1);print(r.shape)
for n,b in dict(dry1=(436,185,640,250),dry2=(620,20,790,85),dry3=(300,355,515,430),pil=(195,175,280,250),close=(545,745,930,960),wet=(450,470,665,522),bot=(320,540,545,650),moss=(305,590,360,650),salt=(545,985,930,1010),cwet=(545,1030,930,1170),joint=(283,95,290,430),salt2=(300,452,420,464)).items():
    p=r[b[1]:b[3],b[0]:b[2]].reshape(-1,3);q=np.percentile(p@[.114,.587,.299],[5,25,50,75,95]);L=p@[.114,.587,.299];print(n,'mean',p.mean(0).round()[::-1],'q',[p[np.abs(L-v)<4].mean(0).round()[::-1].astype(int).tolist() for v in q])
