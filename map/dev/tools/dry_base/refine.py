"""沿原磚三角面一分為四，保留原 UV、接縫和可還原的平滑法線。"""
from math import sin,cos

def refine(mesh,layer,color,add,faces,offset,vertical):
    mesh.calc_loop_triangles()
    points=[(v.co.copy(),v.normal.copy(),None,list(c.color)) for v,c in zip(mesh.vertices,color.data)]
    for loop in mesh.loops:
        i=loop.vertex_index
        points[i]=(*points[i][:2],layer.data[loop.index].uv.copy(),points[i][3])
    cuts={}
    def mid(i,j):
        key=min(i,j),max(i,j)
        if key not in cuts:
            p,n,u,c=points[i]
            q,m,v,d=points[j]
            cuts[key]=len(points)
            points.append(((p+q)*.5,(n+m)*.5,(u+v)*.5,[(x+y)*.5 for x,y in zip(c,d)]))
        return cuts[key]

    for tri in mesh.loop_triangles:
        a,b,c=tri.vertices
        u,v,w=mid(a,b),mid(b,c),mid(c,a)
        for t in ((a,u,w),(b,v,u),(c,w,v),(u,v,w)):
            faces.append([i+offset for i in t])
    attrs=[]
    for p,n,uv,rgb in points:
        add(p,uv,rgb)
        # 原輪廓留在原縫內，只有腹面和肩部加深錘痕。用實際公尺控制深度。
        x,y,z=p
        if not vertical:y=x
        u,v=(t*4%1 for t in uv)
        shoulder=min(1,min(u,1-u)*17,min(v,1-v)*10)
        nick=max(0,sin(11*y+3*z)*cos(18*z-4*y)-.6)
        dz=shoulder*(.005*sin(y*11+z*9)+.003*cos(y*4-z*19)-.051*nick)
        attrs.append((dz,n.length,0))
    return attrs,[n.normalized() for _,n,_,_ in points]
