"""西門南段高細節樣品。執行 python3 -B dev/test/map/west_detail_test.py。"""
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
        # 各排首尾銜接的舊磚不同，最靠內的界線也必須回到舊排高程。
        for row, (left, right) in enumerate([
            (-8.08, -2.74), (-7.44, -2.04), (-8.14, -4.02), (-7.55, -6.02)
        ]):
            for x in (left, right):
                for z in (.092 - .59*row, .092 - .59*row - .607):
                    self.assertAlmostEqual(west.joint(x, z), z, places=5)

    def test_surface(self):
        # 與旱牆外側另存的地表三角形樣點核對。
        run = json.loads((tools / 'ground.json').read_text())[17]
        for i, h in enumerate(run[4]):
            x = run[1] + run[2]*(i/24 - .5) - 223.4583333333
            self.assertLess(abs(west.surface(x, 1.36) + 6.11 - h), .001)

    def test_foot_contact(self):
        points, faces = [], []

        def add(x, y, z, uv, color):
            points.append((x, -y, z))
            return len(points)-1

        west.foot(add, faces.append, west.uv, None)
        # 封底面反向繞行。包含邊及對角線中點，避免跨坡的石底只有中心碰地。
        bottoms = [f for f in faces if len(f)>4 and f[0]>f[-1]]
        self.assertGreater(len(bottoms), 0)
        for face in bottoms:
            for i in face:
                x, d, z = points[i]
                self.assertGreaterEqual(west.surface(x,d)-z, .03)
            for i,j in combinations(face,2):
                x,d,z = [(a+b)/2 for a,b in zip(points[i],points[j])]
                self.assertLess(z, west.surface(x,d))


if __name__ == '__main__':
    unittest.main()
