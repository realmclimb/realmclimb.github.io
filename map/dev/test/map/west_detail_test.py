"""全圖旱側高細節牆段。執行 python3 -B dev/test/map/west_detail_test.py。"""
import json
import sys
import unittest
from itertools import combinations
from pathlib import Path

tools = Path(__file__).resolve().parents[2] / 'tools' / 'dry_base'
sys.path.insert(0, str(tools))
import west_detail as west


class WestDetail(unittest.TestCase):
    def test_course_ends(self):
        self.assertEqual(len(set(west.patterns)),5)
        for boundary in range(6):
            for dx in [-.89,0,.89]:
                x=(boundary-2.5)*65/12+dx
                for row in range(7):
                    for z in (.092-.59*row,.092-.59*row-.607):
                        self.assertAlmostEqual(west.joint(x,z),z,places=5)

    def test_surface(self):
        for x,y,l,v,*samples in json.loads((tools / 'ground.json').read_text()):
            for sign,heights in zip((-1,1),samples):
                surface=west.wall_surface((x,y),v,sign)
                for i,h in enumerate(heights):
                    self.assertLess(abs(surface(l*(i/24-.5),1.36)+6.11-h),.001)

    def test_foot_contact(self):
        data=json.loads((tools/'ground.json').read_text())
        for first,end in [(0,2),(2,4),(4,11),(11,12),(12,14),(14,19)]:
            run=data[first:end]
            n=len(run)
            center=tuple(sum(e[j] for e in run)/n for j in (0,1))
            for sign in (-1,1):
                surface=west.wall_surface(center,run[0][3],sign)
                points,faces=[],[]

                def add(x,y,z,uv,color):
                    points.append((x,-y,z))
                    return len(points)-1

                def hidden(t):
                    return first>=12 and any(abs(center[1]+t-y)<3.9 for y in (233,257))

                for i in range(n):
                    part=i+(sign>0)*n
                    if first==2 and part==2:continue
                    compact=not (first==14 and sign<0)
                    west.foot(add,faces.append,west.uv,surface,i,run[0][2],n,compact,hidden,
                              first*73+part if compact else 714)
                with self.subTest(run=first,side=sign):
                    self.assert_contact(surface,points,faces)

    def assert_contact(self,surface,points,faces):
        # 封底面反向繞行。包含邊及對角線中點，避免跨坡的石底只有中心碰地。
        bottoms = [f for f in faces if len(f)>4 and f[0]>f[-1]]
        self.assertGreater(len(bottoms), 0)
        for face in bottoms:
            for i in face:
                x, d, z = points[i]
                self.assertGreaterEqual(surface(x,d)-z, .03)
            for i,j in combinations(face,2):
                x,d,z = [(a+b)/2 for a,b in zip(points[i],points[j])]
                self.assertLess(z, surface(x,d))


if __name__ == '__main__':
    unittest.main()
