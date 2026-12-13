# Кадр края стола для сцены «Пульт» (ADR 0009; docs/13-art.md, §3 и «Сцены»): Blender строит стол с телефоном,
# рацией, клавиатурой и гарнитурой, Cycles рендерит его с прозрачным фоном. Skia кладёт кадр внизу экрана под монитор с
# живой картой и рисует поверх то, что меняется: огонёк и экранчик телефона, строку рации.
#
# Запуск: python blender/pult.py [--preview] (Blender как модуль Python: pip install bpy==4.5.15, Python 3.11)
# Пишет:
# - assets/scenes/pult-desk.png — кадр стола, RGBA;
# - src/art/pult.gen.ts — размер кадра и места предметов в его пикселях: где касаться, четыре угла экранчиков, огонёк;
# - assets/scenes/pult.json — паспорт: версия Blender, настройки рендера, отпечатки файлов.
# --preview — малый кадр с малым числом выборок в папку scratch, для подбора камеры; файлы игры не трогает.
#
# Оси — Blender: x вправо, y от зрителя вглубь, z вверх; метры. Передний край стола — y = 0, верх стола — z = 0,74.
# Цвета — из src/art/palette.ts и src/ui/theme.ts (одно место для цвета). Что стоит на столе — по источникам листа
# стиля (docs/13-art.md, §3): телефон, гарнитура, клавиатура и мышь — 388н, прил. 8; рация — описания станций.
import hashlib
import json
import math
import os
import re
import sys

import bpy  # noqa: I001 — bpy первым: без него нет bmesh
import bmesh
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

VERSION = '4.5.15'
if bpy.app.version_string.split(' ')[0] != VERSION:
    sys.exit(f'нужен Blender {VERSION}, а это {bpy.app.version_string}')

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import look  # noqa: E402 — общие материалы: зерно, полосы, свечение
PREVIEW = '--preview' in sys.argv

W, H = (1080, 640) if not PREVIEW else (540, 320)
SAMPLES = 128 if not PREVIEW else 24
TOP = 0.74  # верх стола


def colors():
    """Цвета по именам из palette.ts (свои) и theme.ts (брендбук): «#rrggbb» → линейный RGB."""
    out = {}
    for rel in ('src/ui/theme.ts', 'src/art/palette.ts'):
        with open(os.path.join(ROOT, rel), encoding='utf-8') as fh:
            for name, hexs in re.findall(r"^\s+(\w+): '(#[0-9a-fA-F]{6})'", fh.read(), re.M):
                out[name] = hexs
    def lin(h):
        c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
        return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1.0,)
    return {k: lin(v) for k, v in out.items()}


COL = colors()
MATS = {}


def mat(name, color, rough=0.5, metal=0.0, coat=0.0, emit=None, strength=0.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = color
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    if emit is not None:
        b.inputs['Emission Color'].default_value = emit
        b.inputs['Emission Strength'].default_value = strength
    MATS[name] = m
    return m


def finish(ob, material, bevel=0.0, segments=3):
    ob.data.materials.append(material)
    if bevel > 0:
        mod = ob.modifiers.new('bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = segments
        mod.limit_method = 'ANGLE'
    for p in ob.data.polygons:
        p.use_smooth = bevel > 0
    return ob


def box(name, material, size, loc, rot=(0, 0, 0), bevel=0.0, segments=3):
    """Коробка: размер (x, y, z), середина низа — loc, поворот — градусы по x, y, z."""
    bpy.ops.mesh.primitive_cube_add(size=1)
    ob = bpy.context.object
    ob.name = name
    ob.scale = size
    bpy.ops.object.transform_apply(scale=True)
    for v in ob.data.vertices:
        v.co.z += size[2] / 2
    ob.location = loc
    ob.rotation_euler = tuple(math.radians(a) for a in rot)
    return finish(ob, material, bevel, segments)


def cyl(name, material, r, h, loc, rot=(0, 0, 0), sides=24, bevel=0.0, r2=None):
    bpy.ops.mesh.primitive_cone_add(vertices=sides, radius1=r, radius2=r if r2 is None else r2, depth=h)
    ob = bpy.context.object
    ob.name = name
    for v in ob.data.vertices:
        v.co.z += h / 2
    ob.location = loc
    ob.rotation_euler = tuple(math.radians(a) for a in rot)
    return finish(ob, material, bevel)


def parent(children, name, loc, yaw):
    """Собрать предмет: дети в его осях, сам предмет — на столе с поворотом yaw (градусы, по часовой — минус)."""
    root = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(root)
    for c in children:
        c.parent = root
    root.location = loc
    root.rotation_euler = (0, 0, math.radians(yaw))
    return root


# --- материалы
def shade(c, k):
    return (c[0] * k, c[1] * k, c[2] * k, 1.0)


def materials():
    return {
        # столешница — шпон: волокна вдоль кромки, блеск неровный — в нём живёт отсвет монитора
        'desk': look.grain('desk', COL['oak'], COL['veneer'], scale=7, rough=(0.27, 0.52), bump=0.085, coat=0.22, stretch=(1, 24, 22)),
        'edge': mat('edge', COL['edge'], rough=0.5),
        # пластик корпусов — мелкая фактура: блик мягкий, не зеркальный
        'plastic': look.grain('plastic', shade(COL['plastic'], 0.85), COL['plastic'], scale=900.0, rough=(0.3, 0.45), bump=0.04, coat=0.15),
        'dark': look.grain('dark', shade(COL['dark'], 0.85), COL['dark'], scale=900.0, rough=(0.38, 0.55), bump=0.04),
        'key': mat('key', COL['key'], rough=0.55),
        'metal': mat('metal', COL['metal'], rough=0.28, metal=0.9),
        'glass': mat('glass', (0.004, 0.007, 0.009, 1), rough=0.06, coat=0.6),
        'lamp': mat('lamp', COL['kumach'], rough=0.25, coat=0.4),
        'paper': mat('paper', COL['paper'], rough=0.8),
        'cushion': look.grain('cushion', shade(COL['dark'], 0.6), COL['chair'], scale=340, rough=(0.44, 0.72), bump=0.25),
        'felt': look.grain('felt', shade(COL['felt'], 0.66), COL['partition'], scale=620, bump=0.15),
        'rim': mat('rim', COL['graphite'], rough=0.32, metal=0.52),
        'brass': mat('brass', COL['brass'], rough=0.33, metal=0.76),
        'enamel': mat('enamel', COL['enamel'], rough=0.29, metal=0.24, coat=0.27),
        'note': mat('note', COL['memo'], rough=0.82),
        'light': look.glow('light', COL['amberLight'], 11),
        'led': look.glow('led', COL['diode'], 3),
    }


def wire(name, material, radius, points):
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions = '3D'
    curve.bevel_depth = radius
    curve.bevel_resolution = 3
    spline = curve.splines.new('POLY')
    spline.points.add(len(points) - 1)
    for p, coord in zip(spline.points, points):
        p.co = (*coord, 1)
    ob = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(ob)
    ob.data.materials.append(material)
    return ob


def coil(name, M, path, turns):
    # Провод навит вокруг касательной к кривой. На концах пружина сходит к штекерам.
    points = []
    n = turns * 16
    for i in range(n + 1):
        t = i / n
        axis = (Vector(path(t + 0.001)) - Vector(path(t - 0.001))).normalized()
        side = axis.cross(Vector((0, 0, 1))).normalized()
        angle = t * turns * math.tau
        radius = 0.006 * min(1, t * 25, (1 - t) * 25)
        points.append(Vector(path(t)) + radius * (side * math.cos(angle) + side.cross(axis) * math.sin(angle)))
    return wire(name, M['dark'], 0.0026, points)


def scene_objects(M):
    parts = {}
    box('desk_top', M['desk'], (1.9, 0.82, 0.035), (0, 0.26, TOP - 0.035), bevel=0.007)
    box('divider', M['felt'], (1.65, 0.022, 0.255), (0, 0.635, TOP - 0.01), bevel=0.004)
    box('divider_edge', M['rim'], (1.65, 0.025, 0.009), (0, 0.635, TOP + 0.24), bevel=0.002)
    # В фокусе пульт, ближний ряд клавиш чуть размыт.
    kb = [box('kbd', M['dark'], (0.46, 0.155, 0.018), (0, 0, 0), bevel=0.006)]
    for r in range(5):
        for c in range(18):
            x = -0.212 + c * 0.024 + (0.008 if c >= 14 else 0)
            kb.append(box(f'key{r}_{c}', M['key'], (0.022, 0.022, 0.012),
                          (x, -0.052 + r * 0.026, 0.016), bevel=0.003))
            if r >= 3:
                kb.append(box('legend', M['edge'], (0.005 + c % 3 * 0.001, 0.0016, 0.0002),
                              (x - 0.004, -0.047 + r * 0.026, 0.028)))
    parent(kb, 'keyboard', (0.049, 0.018, TOP), 4)
    # Телефон. Экран и индикатор поверх кадра рисует Skia.
    ph = []
    bm = bmesh.new()
    w, d = 0.206, 0.158
    for x in (-w / 2, w / 2):
        for y, z in ((-d / 2, 0.014), (d / 2, 0.139)):
            bm.verts.new((x, y, 0))
            bm.verts.new((x, y, z))
    bm.verts.ensure_lookup_table()
    v = bm.verts
    for f in ((0, 2, 6, 4), (1, 5, 7, 3), (0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6)):
        bm.faces.new([v[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('phone_body')
    bm.to_mesh(me)
    body = bpy.data.objects.new('phone_body', me)
    bpy.context.collection.objects.link(body)
    finish(body, M['plastic'], bevel=0.006)
    ph.append(body)
    tilt = math.degrees(math.atan2(0.125, d))  # наклон верха
    def on_top(x, y, h=0.0):
        """Точка на наклонном верху корпуса: (x, y) — в плоскости стола, h — над верхом."""
        z = 0.014 + (y + d / 2) / d * 0.125
        return (x, y, z + h)
    ph.append(box('phone_display', M['glass'], (0.087, 0.037, 0.003), on_top(0.016, 0.047), rot=(tilt, 0, 0), bevel=0.001))
    for r in range(4):
        for c in range(3):
            x, y = -0.008 + c * 0.028, 0.012 - r * 0.021
            ph.append(box(f'phone_key{r}_{c}', M['dark'], (0.023, 0.019, 0.006),
                          on_top(x, y), rot=(tilt, 0, 0), bevel=0.003))
            # Литые обозначения клавиш остаются частью модели.
            face = bpy.data.curves.new('digit', 'FONT')
            face.body = '123456789*0#'[r * 3 + c]
            face.align_x = face.align_y = 'CENTER'
            face.size = 0.014
            face.materials.append(M['paper'])
            key = bpy.data.objects.new('digit', face)
            bpy.context.collection.objects.link(key)
            key.rotation_euler.x = math.radians(tilt)
            key.location = Vector(on_top(x, y)) + key.rotation_euler.to_matrix() @ Vector((0, 0, 0.0062))
            ph.append(key)
        ph.append(box('function', M['key'], (0.016, 0.011, 0.005), on_top(0.079, 0.023 - r * 0.022),
                      rot=(tilt, 0, 0), bevel=0.002))
    ph.append(box('phone_handset', M['enamel'], (0.051, 0.221, 0.036), on_top(-0.06, 0, 0.019),
                  rot=(tilt, 0, 0), bevel=0.015, segments=6))
    for y in (-0.06, 0.06):
        ph.append(box('ear', M['dark'], (0.056, 0.056, 0.026), on_top(-0.06, y, 0.002),
                      rot=(tilt, 0, 0), bevel=0.009))
    ph.append(cyl('phone_lamp', M['led'], 0.006, 0.004, on_top(0.079, 0.053),
                  rot=(tilt, 0, 0), sides=18, r2=0.005))
    def loop(t):
        return (-0.06 + 0.146 * t, -0.096 - 0.066 * math.sin(t * math.pi),
                0.010 + 0.023 * (1 - t)**9)
    ph.append(coil('handset_cord', M, loop, 34))
    ph.append(wire('plug', M['dark'], 0.003, [loop(1), (0.087, -0.072, 0.009)]))
    parent(ph, 'phone', (-0.242, 0.338, TOP), 7)
    parts['phone'] = {'body': ['phone_body', 'phone_handset'], 'lcd': 'phone_display', 'lamp': 'phone_lamp'}

    # Тангента лежит на базовой станции. Экран рации оставлен под доклад.
    rd = [box('radio_body', M['dark'], (0.185, 0.14, 0.079), (0, 0, 0), bevel=0.007),
          box('faceplate', M['plastic'], (0.178, 0.012, 0.07), (0, -0.07, 0.004), bevel=0.004),
          box('radio_display', M['glass'], (0.081, 0.003, 0.026), (0.021, -0.077, 0.041), bevel=0.001)]
    for j in range(6):
        rd.append(box('vent', M['glass'], (0.048, 0.003, 0.004), (-0.053, -0.076, 0.021 + j * 0.008), bevel=0.001))
    for row in range(2):
        for col in range(4):
            rd.append(box('switch', M['key'], (0.014, 0.005, 0.009),
                          (-0.014 + col * 0.018, -0.077, 0.011 + row * 0.014), bevel=0.002))
    for r, y, matname in [(0.017, -0.076, 'rim'), (0.014, -0.082, 'enamel')]:
        rd.append(cyl('dial', M[matname], r, 0.011, (0.065, y, 0.026), rot=(90, 0, 0), sides=32, bevel=0.002))
    rd.append(cyl('radio_led', M['led'], 0.0028, 0.002, (0.073, -0.076, 0.058), rot=(90, 0, 0)))
    rd.append(box('radio_mic', M['plastic'], (0.071, 0.055, 0.042), (-0.029, -0.012, 0.079), bevel=0.011, segments=5))
    for j in range(4):
        rd.append(box('speaker', M['glass'], (0.044, 0.003, 0.003), (-0.029, -0.039, 0.09 + j * 0.007), bevel=0.001))
    rd.append(coil('cord', M, lambda t: (-0.06 - 0.051 * math.sin(2.31 * t), -0.022 - 0.047 * t,
                                          0.1 - 0.079 * t**2), 17))
    parent(rd, 'radio', (-0.033, 0.38, TOP), 4)
    parts['radio'] = {'body': ['radio_body'], 'lcd': 'radio_display', 'extra': ['radio_mic']}

    # гарнитура висит на подставке: оголовье лежит в седле на верху стойки, чашки — на концах оголовья. До 22.11.2026
    # дуга висела в воздухе на 7 см выше стойки, а чашки стояли несимметрично: цилиндр растёт от своего низа, и левая
    # чашка уходила внутрь дуги, правая — наружу (игра владельца: «один наушник не ровно оторван от дужки»)
    R, ZC, CUP_Z = 0.078, 0.146, 0.105   # радиус дуги, высота её середины, высота середины чашек
    hs = [cyl('hs_base', M['dark'], 0.05, 0.012, (0, 0, 0), sides=32, bevel=0.003),
          cyl('hs_pole', M['metal'], 0.007, 0.2, (0, 0, 0.012), sides=16),
          # седло: верх — ровно под нижней кромкой оголовья
          box('hs_saddle', M['dark'], (0.06, 0.034, 0.012), (0, 0, ZC + R - 0.006 - 0.012), bevel=0.005)]
    # оголовье — гладкая дуга, от её концов вниз — прямые стойки до середины чашек
    band = bpy.data.curves.new('hs_band', 'CURVE')
    band.dimensions = '3D'
    band.bevel_depth = 0.006
    band.bevel_resolution = 4
    arc = band.splines.new('POLY')
    pts = [(-R, 0, CUP_Z)] + [(R * math.sin(math.radians(-90 + k * 4.5)), 0, ZC + R * math.cos(math.radians(-90 + k * 4.5)))
                              for k in range(41)] + [(R, 0, CUP_Z)]
    arc.points.add(len(pts) - 1)
    for k, pt in enumerate(pts):
        arc.points[k].co = (*pt, 1)
    band_ob = bpy.data.objects.new('hs_band', band)
    bpy.context.collection.objects.link(band_ob)
    band_ob.data.materials.append(M['dark'])
    hs.append(band_ob)

    def across(name, material, r, x0, x1, bevel=0.0, sides=28):
        """Цилиндр вдоль x от x0 до x1 на высоте чашек."""
        return cyl(name, material, r, x1 - x0, (x0, 0, CUP_Z), rot=(0, 90, 0), sides=sides, bevel=bevel)
    for s in (-1, 1):
        # корпус чашки, подушка к голове, шарнир к стойке оголовья — зеркально с обеих сторон
        shell, pad, hinge = sorted((s * 0.053, s * 0.075)), sorted((s * 0.037, s * 0.055)), sorted((s * 0.07, s * 0.086))
        hs.append(across(f'hs_cup{s}', M['dark'], 0.036, *shell, bevel=0.005))
        hs.append(across(f'hs_pad{s}', M['cushion'], 0.034, *pad, bevel=0.006))
        hs.append(across(f'hs_hinge{s}', M['dark'], 0.009, *hinge, bevel=0.002, sides=16))
        hs.append(across(f'trim{s}', M['rim'], 0.037, *sorted((s * 0.055, s * 0.058)), bevel=0.001))
        hs.append(box('slider', M['rim'], (0.014, 0.017, 0.027), (s * R, 0, 0.13), bevel=0.003))
    hs.append(wire('hs_boom', M['metal'], 0.0026, [(0.074, -0.019, 0.084), (0.07, -0.061, 0.064),
                                                   (0.048, -0.094, 0.058), (0.006, -0.111, 0.054)]))
    hs.append(box('hs_mic', M['cushion'], (0.031, 0.024, 0.022), (0.001, -0.112, 0.043), bevel=0.01, segments=6))
    parent(hs, 'headset', (0.162, 0.381, TOP), -27)

    # Стопка бумаги, карандашница с сеткой и настольный светильник.
    for i in range(3):
        box('memo', M['paper' if i == 1 else 'note'], (0.075, 0.075, 0.01),
            (0.27, 0.45, TOP + i * 0.0102), rot=(0, 0, 4 - 5 * i), bevel=0.001)
    for z in (0, 0.087):
        cyl('cup_rim', M['rim'], 0.032, 0.004, (0.34, 0.5, TOP + z), sides=36, bevel=0.001)
    for d in (-1, 1):
        for i in range(22):
            a = i * math.tau / 22
            wire('mesh', M['rim'], 0.0007, [(0.34 + 0.031 * math.cos(a + d * t / 5),
                  0.5 + 0.031 * math.sin(a + d * t / 5), TOP + t * 0.0088) for t in range(11)])
    for i, color in enumerate(('metal', 'brass', 'plastic', 'metal')):
        cyl('pen', M[color], 0.004, 0.14 - (i % 2) * 0.015, (0.338, 0.49 + i * 0.006, TOP),
            rot=(0, -12 + i * 8, 0), bevel=0.001)
    cyl('lamp_base', M['enamel'], 0.063, 0.02, (0.352, 0.336, TOP), sides=64, bevel=0.004, r2=0.058)
    wire('lamp_arm', M['brass'], 0.006, [(0.36, 0.336, TOP + 0.018), (0.36, 0.336, TOP + 0.218),
                                       (0.353, 0.336, TOP + 0.244), (0.323, 0.336, TOP + 0.279)])
    shade_parts = [cyl('reflector', M['light'], 0.056, 0.002, (0, 0, 0), sides=64)]
    for i, (r, r2, z, h) in enumerate([(0.059, 0.055, 0.001, 0.017), (0.055, 0.037, 0.018, 0.028),
                                       (0.037, 0.018, 0.046, 0.012), (0.015, 0.015, 0.058, 0.012)]):
        shade_parts.append(cyl('shade', M['enamel'], r, h, (0, 0, z), sides=64, bevel=0.001, r2=r2))
    parent(shade_parts, 'desk_lamp', (0.299, 0.335, TOP + 0.222), -5).rotation_euler = (math.radians(-26), math.radians(16), 0)
    return parts


def lights():
    def panel(name, pos, target, energy, size, color):
        bpy.ops.object.light_add(type='AREA', location=pos)
        lamp = bpy.context.object
        lamp.name = name
        lamp.data.size = size
        lamp.data.energy = energy
        lamp.data.color = color
        lamp.rotation_euler = (Vector(target) - lamp.location).to_track_quat('-Z', 'Y').to_euler()
        lamp.visible_glossy = False
    panel('monitor', (-0.22, -0.025, 1.33), (-0.11, 0.29, TOP), 6.8, 0.7, (0.8, 0.9, 1))
    panel('lamp', (0.291, 0.326, TOP + 0.201), (0.233, 0.26, TOP), 5.8, 0.096, (1, 0.58, 0.27))
    panel('rim', (-0.47, 0.583, 1.14), (-0.15, 0.23, TOP), 8, 0.36, (0.56, 0.72, 1))
    world = bpy.data.worlds.new('hall')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.055, 0.062, 0.073, 1)
    bpy.context.scene.world = world


def camera():
    """Взгляд сидящего диспетчера на край стола под монитором."""
    bpy.ops.object.camera_add(location=(0, -0.78, 1.084))
    cam = bpy.context.object
    target = Vector((0, 0.347, TOP + 0.103))
    cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = 51
    cam.data.sensor_width = 36
    cam.data.dof.use_dof = True
    cam.data.dof.focus_distance = (target - cam.location).length
    cam.data.dof.aperture_fstop = 7.1
    bpy.context.scene.camera = cam
    return cam


def project(scene, cam, names):
    """Пиксели кадра (x вправо, y вниз) для всех вершин названных предметов, с модификаторами."""
    deps = bpy.context.evaluated_depsgraph_get()
    pts = []
    for n in names:
        ob = bpy.data.objects[n].evaluated_get(deps)
        for v in ob.to_mesh().vertices:
            c = world_to_camera_view(scene, cam, ob.matrix_world @ v.co)
            pts.append((c.x * W, (1 - c.y) * H))
        ob.to_mesh_clear()
    return pts


def rect(pts):
    """Прямоугольник касания, обрезанный по кадру."""
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    return [max(0, round(min(xs))), max(0, round(min(ys))), min(W, round(max(xs))), min(H, round(max(ys)))]


def face_quad(scene, cam, name, normal):
    """Четыре угла грани предмета с нормалью `normal` в его осях (экранчик), по часовой от левого верхнего."""
    ob = bpy.data.objects[name]
    me = ob.data
    best = max(me.polygons, key=lambda p: p.normal.dot(Vector(normal)))
    corners = []
    for i in best.vertices:
        c = world_to_camera_view(scene, cam, ob.matrix_world @ me.vertices[i].co)
        corners.append((c.x * W, (1 - c.y) * H))
    cx, cy = sum(p[0] for p in corners) / 4, sum(p[1] for p in corners) / 4
    corners.sort(key=lambda p: math.atan2(p[1] - cy, p[0] - cx))  # по часовой (y вниз)
    first = min(range(4), key=lambda i: corners[i][0] + corners[i][1])  # левый верхний — ближе всех к углу кадра
    corners = corners[first:] + corners[:first]
    return [[round(x, 1), round(y, 1)] for x, y in corners]


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    M = materials()
    parts = scene_objects(M)
    lights()
    cam = camera()
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = SAMPLES
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.035
    scene.cycles.adaptive_min_samples = 12
    scene.cycles.seed = 7
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = 4
    scene.render.resolution_x, scene.render.resolution_y = W, H
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Base Contrast'
    scene.view_settings.exposure = -0.3
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.compression = 90
    bpy.context.view_layer.update()

    phone = parts['phone']
    lamp = rect(project(scene, cam, [phone['lamp']]))
    places = {
        'phone': {
            'tap': rect(project(scene, cam, phone['body'] + [phone['lcd']])),
            'lcd': face_quad(scene, cam, phone['lcd'], (0, 0, 1)),
            'lamp': [round((lamp[0] + lamp[2]) / 2, 1), round((lamp[1] + lamp[3]) / 2, 1), round(max(lamp[2] - lamp[0], lamp[3] - lamp[1]) / 2, 1)],
        },
        'radio': {
            'tap': rect(project(scene, cam, parts['radio']['body'] + parts['radio']['extra'])),
            'lcd': face_quad(scene, cam, parts['radio']['lcd'], (0, -1, 0)),
        },
    }

    if PREVIEW:
        out = os.path.join(os.environ.get('PULT_PREVIEW', '/tmp'), 'pult-preview.png')
        scene.render.filepath = out
        bpy.ops.render.render(write_still=True)
        print('предпросмотр:', out, json.dumps(places))
        return

    png = os.path.join(ROOT, 'assets', 'scenes', 'pult-desk.png')
    os.makedirs(os.path.dirname(png), exist_ok=True)
    scene.render.filepath = png
    bpy.ops.render.render(write_still=True)

    gen = os.path.join(ROOT, 'src', 'art', 'pult.gen.ts')
    lines = [
        '// Сделано blender/pult.py (Blender ' + VERSION + ') — руками не править. Кадр края стола для сцены «Пульт»',
        '// (assets/scenes/pult-desk.png) и места предметов в его пикселях: x вправо, y вниз. tap — прямоугольник касания',
        '// [x0, y0, x1, y1]; lcd — четыре угла экранчика по часовой от левого верхнего; lamp — огонёк [x, y, радиус].',
        f'export const PULT = {json.dumps({"w": W, "h": H, **places}, ensure_ascii=False)} as const;',
        '',
    ]
    with open(gen, 'w', encoding='utf-8', newline='\n') as fh:
        fh.write('\n'.join(lines))

    def sha(path):
        with open(path, 'rb') as fh:
            return hashlib.sha256(fh.read()).hexdigest()
    passport = {
        'id': 'pult',
        'name': 'Край стола диспетчера для сцены «Пульт»: телефон, рация, клавиатура, гарнитура',
        'licence': 'своя работа студии «Горница»',
        'made': {'script': 'blender/pult.py', 'blender': VERSION, 'engine': 'CYCLES', 'samples': SAMPLES, 'adaptiveThreshold': 0.035, 'minSamples': 12,
                 'denoiser': 'OPENIMAGEDENOISE', 'seed': 7, 'size': [W, H]},
        'files': {
            'assets/scenes/pult-desk.png': {'sha256': sha(png), 'bytes': os.path.getsize(png)},
            'src/art/pult.gen.ts': {'sha256': sha(gen), 'bytes': os.path.getsize(gen)},
        },
    }
    with open(os.path.join(ROOT, 'assets', 'scenes', 'pult.json'), 'w', encoding='utf-8', newline='\n') as fh:
        json.dump(passport, fh, ensure_ascii=False, indent=2)
        fh.write('\n')
    print('пульт:', json.dumps(places))


main()
