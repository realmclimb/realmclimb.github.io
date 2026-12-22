"""Blender 共用工具：把 capture.py 錄到的主角（骨架、蒙皮、武器）建進 Blender，擺姿勢、出圖。
座標沿用遊戲：公尺、Y 朝上、角色面向 +Z、角色左手在 +X。"""
import gzip, json, math
import numpy as np
import bpy
from mathutils import Matrix, Vector

N = lambda b: b.replace('mixamorig', '')
M4 = lambda m: np.array(m, dtype=float).reshape(4, 4).T


def load(path):
    with gzip.open(path, 'rt') as f: d = json.load(f)
    d['names'] = [N(b) for b in d['bones']]
    d['parent'] = {N(b): N(p) for b, p in zip(d['bones'], d['parents'])}
    return d


def world(d, row): return {k: M4(m) for k, m in zip(d['names'], row)}


def unit(m):
    """去掉縮放，只留正交旋轉與位置"""
    r = m.copy()
    for i in range(3): r[:3, i] /= np.linalg.norm(r[:3, i])
    return r


class Rig:
    def __init__(self, d, cloak=False):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.d = d; self.objs = []
        body = next(m for m in d['meshes'] if m['name'] == 'Mesh_0')
        self.rest = {N(b): np.linalg.inv(M4(i)) for b, i in zip(body['bones'], body['inv'])}
        arm = bpy.data.armatures.new('hero'); self.arm = bpy.data.objects.new('hero', arm); bpy.context.scene.collection.objects.link(self.arm)
        bpy.context.view_layer.objects.active = self.arm; bpy.ops.object.mode_set(mode='EDIT')
        for k, m in self.rest.items():
            e = arm.edit_bones.new(k); e.head = (0, 0, 0); e.tail = (0, .05, 0); e.matrix = Matrix(unit(m).tolist())
        for k in self.rest:
            p = d['parent'].get(k)
            if p in self.rest: arm.edit_bones[k].parent = arm.edit_bones[p]
        bpy.ops.object.mode_set(mode='OBJECT'); self.arm.hide_render = True
        self.parts = {}
        for i, m in enumerate(d['meshes'] + (d['cloak'] if cloak else [])): self.mesh(m, i)
        self.stage()

    def mesh(self, m, i):
        me = bpy.data.meshes.new(m['name'] + str(i)); pos = np.array(m['pos'], dtype=float).reshape(-1, 3); idx = np.array(m['idx']).reshape(-1, 3)
        if 'si' in m:
            b = M4(m['bind']); pos = pos @ b[:3, :3].T + b[:3, 3]
        me.from_pydata(pos.tolist(), [], idx.tolist()); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        c = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT'); col = np.ones((len(pos), 4)); col[:, :3] = np.array(m['col']).reshape(-1, 3); c.data.foreach_set('color', col.ravel())
        o = bpy.data.objects.new(me.name, me); bpy.context.scene.collection.objects.link(o)
        mat = bpy.data.materials.new('m'); mat.use_nodes = True; t = mat.node_tree; a = t.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'c'
        bs = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED'); bs.inputs['Roughness'].default_value = .8; t.links.new(a.outputs[0], bs.inputs['Base Color']); me.materials.append(mat)
        if 'si' in m:
            si = np.array(m['si']).reshape(-1, 4); sw = np.array(m['sw']).reshape(-1, 4); g = {}
            for b in np.unique(si): g[b] = o.vertex_groups.new(name=N(m['bones'][b]))
            for b, vg in g.items():
                w = (sw * (si == b)).sum(1)
                for v in np.nonzero(w > 0)[0]: vg.add([int(v)], float(w[v]), 'REPLACE')
            mod = o.modifiers.new('a', 'ARMATURE'); mod.object = self.arm
            # 蒙皮矩陣＝姿勢 × 綁定反矩陣，骨頭縮放已併進頂點
        else: self.parts.setdefault(m['parent'], []).append((o, M4(m['local'])))
        self.objs.append(o)

    def pose(self, W, gear=None):
        """W：骨名 → 4×4（角色座標）。直接寫姿勢矩陣，順序由父到子"""
        pb = self.arm.pose.bones; done = {}
        for k in self.d['names']:
            if k not in self.rest: continue
            p = self.d['parent'].get(k); m = unit(W[k]); rest = unit(self.rest[k])
            if p in done:
                rel_rest = np.linalg.inv(unit(self.rest[p])) @ rest; basis = np.linalg.inv(rel_rest) @ np.linalg.inv(done[p]) @ m
            else: basis = np.linalg.inv(rest) @ m
            pb[k].matrix_basis = Matrix(basis.tolist()); done[k] = m
        for k, l in self.parts.items():
            m = W[k] if k in W else W.get('mixamorig' + k) if k.startswith('mixamorig') is False else W[N(k)]
            if k.startswith('trial-'): m = gear[k] if gear else None
            for o, loc in l:
                o.hide_render = m is None
                if m is not None: o.matrix_world = Matrix((np.array(m) @ loc).tolist())

    def stage(self):
        s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = 12; s.cycles.use_denoising = False; s.cycles.max_bounces = 2
        s.render.threads_mode = 'FIXED'; s.render.threads = 2; s.view_settings.view_transform = 'Standard'
        w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.62, .68, .76, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .75
        L = bpy.data.lights.new('sun', 'SUN'); L.energy = 2.6; L.angle = .1; self.sun = bpy.data.objects.new('sun', L); s.collection.objects.link(self.sun)
        c = bpy.data.cameras.new('c'); self.cam = bpy.data.objects.new('c', c); s.collection.objects.link(self.cam); s.camera = self.cam; c.lens_unit = 'FOV'; c.angle = math.radians(24)

    def look(self, yaw, pitch=8, dist=4.3, at=(0, .78, 0)):
        """yaw 0＝正面，90＝角色左側，180＝背面"""
        a, p = math.radians(yaw), math.radians(pitch); d = Vector((math.sin(a) * math.cos(p), math.sin(p), math.cos(a) * math.cos(p))); at = Vector(at)
        z = d; x = Vector((0, 1, 0)).cross(z).normalized() if abs(d.y) < .99 else Vector((1, 0, 0)); y = z.cross(x)
        self.cam.matrix_world = Matrix.Translation(at + d * dist) @ Matrix((x, y, z)).transposed().to_4x4()
        l = (d * .7 + Vector((0, 1, 0)) + x * .5).normalized(); self.sun.rotation_euler = l.to_track_quat('Z', 'Y').to_euler()

    def shot(self, path, w=240, h=300):
        r = bpy.context.scene.render; r.resolution_x = w; r.resolution_y = h; r.filepath = path; r.image_settings.file_format = 'PNG'; bpy.ops.render.render(write_still=True)


VIEWS = {'前': (0, 8), '左': (90, 8), '右': (-90, 8), '後': (180, 8), '上': (180, 75)}
