"""輸出三面逐刀圖；取消圖採 tw_flurry.mjs 算出的局部骨架。"""
from check_flurry import *
from PIL import Image, ImageDraw, ImageFont


def sheet(A, rows, view, title, path):
    w, h, pad, head = 322, 300, 6, 68
    canvas = Image.new('RGB',(pad+len(rows[0])*(w+pad),head+len(rows)*(h+pad)), '#171c29')
    ink = ImageDraw.Draw(canvas)
    ink.text((16,10), title, font=ImageFont.truetype(ras.FONT,30),fill='#f1e8dd')
    for i,row in enumerate(rows):
        for j,(W,label,active) in enumerate(row):
            x,y=pad+j*(w+pad),head+i*(h+pad)
            im=picture(A,W,view,size=(w,h),dist=5.7,at=(0,.80,0),ss=2)
            canvas.paste(ras.label(im,label,18),(x,y))
            if active:
                ink.rectangle((x,y,x+w-1,y+h-1),outline='#ffc876' if i==6 else '#daaafa',width=4)
    canvas.save(path,quality=93,subsampling=0)


if __name__=='__main__':
    src,st,dest=sys.argv[1:]
    for s,sex in zip('mf','男女'):
        A=Actor(src,'tw',s)
        F=decode(A,json.loads((HERE.parents[2]/'c/tw_flurry.json').read_text())['clips']['TW_FLURRY'][s])
        def run(label,seq,mark=None):
            return [(F[j],f'{label}   {j:02}',j==mark) for j in seq]
        rows=[run('起手',[0,1,2,3,4])]
        for i,(t,name) in enumerate(zip(HITS,['右斜劈','左橫掃','右上撩','左斜劈','右反手','雙刀下劈'])):
            f=round(t)
            rows.append(run(f'{i+1} · {name}',[f-4,f-2,f,f+2,f+4],f))
        rows.append(run('收招',[62,65,69,74,78]))
        for view,file in zip('前左後',['front','side','back']):
            sheet(A,rows,view,f'亂舞    /    {sex}    /    {view}視    ·    60 FPS    ·    框線為最接近傷害時刻的整格',Path(dest)/f'{s}-{file}.jpg')
        paths=json.loads((Path(st)/f'exit{s}.json').read_text())
        q=local(A,A.W0)[0]
        cuts=[]
        for f in (4,13,23,32,42,52,61):
            row=[(F[f],f'取消   {f:02}',False)]
            for j in (1,3,5,6):
                h,r=paths[f][j-1]
                row.append((world(A,{**q,**dict(zip(PARTS,r))},h),f'+{j}',False))
            cuts.append(row)
        sheet(A,cuts,'左前',f'亂舞    /    {sex}    /    翻滾切出    ·    起手、五個刀間、末刀後',Path(dest)/f'{s}-exit.jpg')
