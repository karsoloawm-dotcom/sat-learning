"""Build and export the film's original commuter stock in Blender 5.3.

Run Blender headless with --python-exit-code 1 --python this_file.
Append -- --still FILE to render a Cycles view of the editable scene.
Local +Y is forward, Z is up, and the pivot is over the track centre.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
import argparse
import math
import sys

import bpy
import numpy as np
import OpenImageIO as oiio
from mathutils import Vector


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
HALF_LENGTH = 9.78
SIDE = 1.28
WINDOWS = (8.64, 5.96, 4.77, 3.65, 1.42, .17, -.97, -3.36, -4.55, -5.77, -8.55)
DOORS = (7.20, 2.55, -2.12, -6.95)


def material(name, rgb, roughness, metal=0., emission=0.):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*rgb, 1.)
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metal
    shader.inputs['Emission Color'].default_value = (*rgb, 1.)
    shader.inputs['Emission Strength'].default_value = emission
    return mat, shader


def packed_image(directory, name, data, normal=False):
    path = directory / (name + '.jpg')
    height, width = data.shape[:2]
    writer = oiio.ImageOutput.create(str(path))
    spec = oiio.ImageSpec(width, height, 3, oiio.UINT8)
    spec.attribute('CompressionQuality', 88)
    writer.open(str(path), spec)
    writer.write_image(np.ascontiguousarray(np.clip(data, 0., 255.), dtype=np.uint8))
    writer.close()
    image = bpy.data.images.load(str(path))
    if normal:
        image.colorspace_settings.name = 'Non-Color'
    image.pack()
    image.filepath = '//' + path.name
    return image


def palette(directory):
    y,x = np.mgrid[0:1:768j,0:1:1536j].astype(np.float32)
    rng = np.random.default_rng(329)
    brushed = rng.normal(0, .53, (768,1)) + .16*np.sin(y*1870 + x*4.)
    streak = np.zeros_like(x)
    for _ in range(145):
        start, fall = rng.choice((.17,.39,.60,.77,.93)), rng.uniform(.04,.35)
        u, width = rng.random(), rng.uniform(.0006,.003)
        d = (y-start)/fall
        drip = np.exp(-((x-u-.0011*d)/width)**2)
        drip *= np.clip(1-d,0,1)*np.clip(d*18,0,1)
        streak += drip*rng.uniform(.15,.83)
    cloudy = .4*np.sin(54*x+4*y)+.23*np.sin(93*x-2*y) + .22*np.sin(18*x+24*y)
    skirt = np.clip((y-.73)*4.4,0.,1.)*(.62+.22*np.sin(x*83.)+.16*np.cos(x*51.+y*8.))
    tone = 177 + 5*brushed + 8*cloudy - 33*streak - 27*skirt + 1.5*rng.normal(0,1,x.shape)
    dy,dx = np.gradient(.13*brushed + .22*cloudy - .55*streak)
    magnitude = np.sqrt(1.+1.7**2*(dx*dx+dy*dy))
    relief = 127.5 + 127.5*np.stack((-1.7*dx,1.7*dy,np.ones_like(dx)),axis=-1)/magnitude[:,:,None]

    steel,shader = material('Brushed stainless with rain trails',(.43,.49,.50),.30,1.)
    shader.inputs['Coat Weight'].default_value = .27
    shader.inputs['Coat Roughness'].default_value = .23
    tree = steel.node_tree
    pigment = tree.nodes.new('ShaderNodeTexImage')
    pigment.image = packed_image(directory,'Railcar stainless colour',np.stack((tone-3,tone+3,tone+6),axis=-1))
    tree.links.new(pigment.outputs['Color'],shader.inputs['Base Color'])
    tex = tree.nodes.new('ShaderNodeTexImage')
    tex.image = packed_image(directory,'Railcar stainless relief',relief,True)
    normal = tree.nodes.new('ShaderNodeNormalMap')
    normal.inputs['Strength'].default_value = .40
    tree.links.new(tex.outputs['Color'],normal.inputs['Color'])
    tree.links.new(normal.outputs['Normal'],shader.inputs['Normal'])

    specs = {
        'satin': ('Satin aluminium edging',(.34,.40,.42),.44,.40,0),
        'rubber': ('Plug seals and black cable',(.024,.030,.032),.74,.02,0),
        'roof': ('Rain-darkened roof and equipment',(.149,.181,.19),.38,.48,0),
        'band': ('Muted green fleet enamel',(.125,.275,.183),.39,.14,0),
        'band edge': ('Faded warm grey stripe',(.47,.51,.42),.52,.19,0),
        'bogie': ('Graphite bogie castings',(.075,.072,.065),.74,.28,0),
        'tread': ('Polished wheel flanges',(.21,.24,.25),.40,.62,0),
        'front': ('Painted driver cab fascia',(.61,.63,.58),.44,.19,0),
        'windscreen': ('Cab windscreen',(.048,.092,.103),.22,.17,.13),
        'trim inside': ('Grey carriage laminate',(.53,.61,.66),.67,0,.46),
        'seat': ('Heather commuter upholstery',(.17,.22,.21),.83,0,.11),
        'ceiling': ('Cool-white fluorescent strip',(.78,.90,1.),.43,0,1.92),
        'lamp': ('Warm forward lamp',(.99,.86,.62),.25,0,2.2),
        'tail': ('Red tail lamp',(.72,.041,.014),.29,0,1.8),
    }
    mats = {key:material(*spec)[0] for key,spec in specs.items()}
    mats['steel'] = steel

    pane,shader = material('Rain on carriage glass',(.18,.24,.26),.135,.05)
    shader.inputs['Alpha'].default_value = .25
    shader.inputs['Emission Color'].default_value = (.135,.217,.28,1.)
    shader.inputs['Emission Strength'].default_value = .25
    shader.inputs['Coat Weight'].default_value = .40
    shader.inputs['Coat Roughness'].default_value = .13
    pane.surface_render_method = 'BLENDED'
    mats['pane'] = pane
    spill,shader = material('Carriage light spill',(.72,.84,1.),.76,0,.83)
    color = spill.node_tree.nodes.new('ShaderNodeVertexColor')
    color.layer_name = 'Fade'
    spill.node_tree.links.new(color.outputs['Color'],shader.inputs['Base Color'])
    spill.node_tree.links.new(color.outputs['Alpha'],shader.inputs['Alpha'])
    spill.surface_render_method = 'BLENDED'
    mats['spill'] = spill
    return mats


class Part:
    """A named editable mesh with continuous sheet-metal UVs."""
    def __init__(self):
        self.points, self.faces, self.fade = [], [], []

    def face(self, points, fade=None):
        points = [tuple(p) for p in points]
        start = len(self.points)
        self.points.extend(points)
        self.faces.append(tuple(range(start,start + len(points))))
        self.fade.extend(fade if fade is not None else (1.,)*len(points))

    def box(self, center, size):
        x,y,z = center
        a,b,c = (n*.5 for n in size)
        p = [(x+dx,y+dy,z+dz) for dz in (-c,c) for dx,dy in ((-a,-b),(a,-b),(a,b),(-a,b))]
        for ids in ((0,3,2,1),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7),(4,5,6,7)):
            self.face([p[i] for i in ids])

    def bar(self, a, b, radius, sides=8):
        a,b = Vector(a),Vector(b)
        direction = (b-a).normalized()
        helper = Vector((0,0,1) if abs(direction.z)<.88 else (0,1,0))
        u = direction.cross(helper).normalized()*radius
        v = direction.cross(u)
        ring = [u*math.cos(math.tau*i/sides)+v*math.sin(math.tau*i/sides) for i in range(sides)]
        self.face([a+p for p in reversed(ring)])
        for i,p in enumerate(ring):
            q = ring[(i+1)%sides]
            self.face((a+p,a+q,b+q,b+p))
        self.face([b+p for p in ring])

    def object(self, name, material, collection, parent=None):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.points,[],self.faces)
        mesh.materials.append(material)
        uv = mesh.uv_layers.new(name='Sheet layout')
        for loop in mesh.loops:
            x,y,z = mesh.vertices[loop.vertex_index].co
            uv.data[loop.index].uv = ((y+HALF_LENGTH)/(2*HALF_LENGTH),(z-.94)/2.52)
        if min(self.fade)<1.:
            colors = mesh.color_attributes.new(name='Fade',type='BYTE_COLOR',domain='CORNER')
            for loop,entry in zip(mesh.loops,colors.data):
                entry.color = (.72,.84,1.,self.fade[loop.vertex_index])
        obj = bpy.data.objects.new(name,mesh)
        collection.objects.link(obj)
        obj.parent = parent
        return obj


def plate(bounds, rounding):
    a,b,lo,hi = bounds
    r = rounding
    return [(a+r,lo),(b-r,lo),(b,lo+r),(b,hi-r),(b-r,hi),(a+r,hi),(a,hi-r),(a,lo+r)]


def side_face(part, side, depth, points):
    xyz = [(side*depth,y,z) for y,z in points]
    part.face(xyz if side>0 else xyz[::-1])


def side_ring(part, side, depth, outer, inner):
    for i in range(len(outer)):
        j = (i+1)%len(outer)
        side_face(part,side,depth,(outer[i],outer[j],inner[j],inner[i]))


def opening(skin, gasket, pane, side, depth, outer, aperture, rounding=.065):
    inner = plate(aperture,rounding)
    a,b,lo,hi = aperture
    clear = plate((a+.028,b-.028,lo+.028,hi-.028),rounding*.79)
    side_ring(skin,side,depth,plate(outer,.008),inner)
    side_ring(gasket,side,depth+.001,inner,clear)
    side_face(pane,side,depth-.009,clear)


def car_side(parts, side, cab_at):
    shell, doors = parts['Skin'], parts['Flush plug leaves']
    seams, window, dark = parts['Inlaid door seals'], parts['Cabin panes'], parts['Cab side glazing']
    band, trim = parts['Green enamel'], parts['Pressed seams and trim']
    stations = sorted([(y,.57,True) for y in DOORS]+[(y,.49 if abs(y)<8 else .32,False) for y in WINDOWS])
    end = -HALF_LENGTH
    for y,half,door in stations:
        a,b = y-half,y+half
        side_face(shell,side,SIDE,((end,1.12),(a,1.12),(a,3.05),(end,3.05)))
        if not door:
            opening(shell,seams,dark if cab_at*y>7.9 else window,side,SIDE,(a,b,1.12,3.05),(a,b,1.84,2.63))
            end = b
            continue

        # Recessed perimeter and center seams keep the plug leaves in the body plane.
        side_ring(shell,side,SIDE,plate((a,b,1.12,3.05),.008),plate((a,b,1.145,2.98),.037))
        side_ring(seams,side,SIDE-.005,plate((a,b,1.145,2.98),.037),plate((a+.012,b-.012,1.16,2.965),.032))
        side_face(seams,side,SIDE-.008,((y-.010,1.16),(y+.010,1.16),(y+.010,2.965),(y-.010,2.965)))
        for left,right in ((a+.012,y-.010),(y+.010,b-.012)):
            opening(doors,seams,window,side,SIDE-.003,(left,right,1.16,2.965),(left+.095,right-.095,2.105,2.68))
            middle = (left+right)*.5
            trim.box((side*(SIDE-.001),middle,2.02),(.014,.095,.015))
        trim.box((side*1.295,y,1.138),(.062,half*2+.08,.039))
        end = b
    side_face(shell,side,SIDE,((end,1.12),(HALF_LENGTH,1.12),(HALF_LENGTH,3.05),(end,3.05)))

    end = -HALF_LENGTH
    for y in sorted(DOORS):
        a,b = y-.57,y+.57
        for left,right,x in ((end,a,SIDE+.001),(a+.016,y-.011,SIDE-.001),(y+.011,b-.016,SIDE-.001)):
            side_face(band,side,x,((left,1.50),(right,1.50),(right,1.705),(left,1.705)))
            side_face(parts['Stripe'],side,x,((left,1.725),(right,1.725),(right,1.754),(left,1.754)))
        end = b
    side_face(band,side,SIDE+.001,((end,1.50),(HALF_LENGTH,1.50),(HALF_LENGTH,1.705),(end,1.705)))
    side_face(parts['Stripe'],side,SIDE+.001,((end,1.725),(HALF_LENGTH,1.725),(HALF_LENGTH,1.754),(end,1.754)))
    for z in (1.175,1.236,2.94,3.035):
        trim.box((side*(SIDE-.004),0,z),(.018,19.49,.016 if z<2.9 else .011))


PART_MATERIAL = {
    'Skin':'steel', 'Flush plug leaves':'steel', 'Inlaid door seals':'rubber', 'Cabin panes':'pane',
    'Cab side glazing':'windscreen', 'Green enamel':'band', 'Stripe':'band edge',
    'Pressed seams and trim':'satin', 'Rain gutter and air conditioners':'roof', 'Cab end':'front',
    'Running gear':'bogie', 'Wheel treads and axles':'tread', 'Cabin wall lining':'trim inside',
    'Interior seats':'seat', 'Light strips':'ceiling', 'Forward lamps':'lamp', 'Tail lamps':'tail',
    'Cabin spill on ballast':'spill',
}


def build_car(collection, roots, label, mats, cab, pantograph=False):
    car = bpy.data.objects.new(label,None)
    roots.append(car)
    collection.objects.link(car)
    parts = {name:Part() for name in PART_MATERIAL}
    shell,roof = parts['Skin'],parts['Rain gutter and air conditioners']
    ends,gear = parts['Cab end'],parts['Running gear']
    glass,seals = parts['Cab side glazing'],parts['Inlaid door seals']
    trim,tread = parts['Pressed seams and trim'],parts['Wheel treads and axles']
    for side in (-1,1):
        car_side(parts,side,cab)
    for section in (((-SIDE,3.05),(-1.22,3.24),(-1.055,3.37),(-.83,3.43),(.83,3.43),
                     (1.055,3.37),(1.22,3.24),(SIDE,3.05)),
                    ((SIDE,1.12),(1.16,.98),(-1.16,.98),(-SIDE,1.12))):
        for (x,z),(next_x,next_z) in zip(section,section[1:]):
            shell.face(((x,-HALF_LENGTH,z),(x,HALF_LENGTH,z),(next_x,HALF_LENGTH,next_z),(next_x,-HALF_LENGTH,next_z)))
    for y in (-6.3,3.65):
        roof.box((0,y,3.49),(1.55,1.35,.16))
        for x in np.linspace(-.61,.61,9):
            seals.box((x,y,3.574),(.021,.91,.009))
    for y in (-3.05,-1.22,1.46,3.59):
        gear.box((0,y,.83),(1.39,.91,.29))

    for side in (-1,1):
        y = side*HALF_LENGTH
        ends.box((0,y-side*.028,2.17),(2.49,.067,2.03))
        parts['Green enamel'].box((0,y+side*.012,1.62),(2.46,.021,.209))
        if cab==side:
            seals.box((0,y+side*.019,2.65),(2.32,.026,.96))
            for x in (-.57,.57):
                glass.box((x,y+side*.036,2.65),(1.05,.016,.70))
                seals.bar((x-.31,y+side*.047,2.39),(x+.30,y+side*.047,2.67),.012,6)
                seals.box((x*1.64,y+side*.026,1.392),(.37,.033,.20))
                parts['Forward lamps' if side==1 else 'Tail lamps'].box((x*1.64,y+side*.048,1.392),(.26,.012,.11))
            seals.box((0,y+side*.015,3.205),(.77,.043,.145))
            for x in (-.23,-.16,-.09,.04,.11,.18,.25):
                parts['Light strips'].box((x,y+side*.041,3.205),(.033,.012,.059))
            trim.box((0,y-side*.009,1.069),(2.25,.24,.16))
        else:
            seals.box((0,y+side*.064,1.985),(1.06,.128,1.72))
            trim.box((0,y+side*.134,2.005),(.70,.022,1.50))
            glass.box((0,y+side*.147,2.28),(.40,.013,.63))
        gear.box((0,y,.74),(.37,.38,.22))
        gear.bar((-.29,y,.78),(-.12,y+side*.149,.70),.025,7)

    # Both bogies have their own axle pairs, brake housings, springs and side frames.
    for y in (-6.55,6.55):
        gear.box((0,y,.76),(1.14,2.33,.19))
        for x in (-.87,.87):
            gear.box((x,y,.735),(.17,2.17,.181))
            for offset in (-.83,.83):
                gear.box((x,y+offset,.608),(.18,.27,.24))
                trim.box((x,y+offset,.76),(.17,.22,.058))
            for offset in (-.26,.26):
                for z in (.80,.841,.882,.923):
                    tread.bar((x,y+offset,z),(x,y+offset,z+.023),.065,9)
        for offset in (-.82,.82):
            yy = y+offset
            tread.bar((-.75,yy,.64),(.75,yy,.64),.081,10)
            for side in (-1,1):
                gear.bar((side*.58,yy,.64),(side*.747,yy,.64),.382,20)
                tread.bar((side*.63,yy,.64),(side*.700,yy,.64),.390,20)
                tread.bar((side*.748,yy,.64),(side*.772,yy,.64),.198,14)
        gear.box((.25,y+.48,.582),(.54,.40,.21))

    if pantograph:
        roof.box((0,-6.39,3.57),(1.15,1.22,.16))
        for x in (-.41,.41):
            base,knee,tip = (x,-6.53,3.73),(x,-7.23,4.36),(x,-6.64,5.25)
            trim.bar(base,knee,.049)
            trim.bar(knee,tip,.036)
            seals.bar((x,-6.04,3.73),knee,.027)
            for z in (3.66,3.72,3.78):
                seals.bar((x,-6.53,z),(x,-6.53,z+.027),.081)
        seals.bar((-.675,-6.64,5.26),(.675,-6.64,5.26),.037)

    lining,seats = parts['Cabin wall lining'],parts['Interior seats']
    lamps,spill = parts['Light strips'],parts['Cabin spill on ballast']
    lining.box((0,0,1.20),(2.25,18.05,.10))
    lining.box((0,0,3.006),(2.36,18.28,.075))
    for y in (-9.12,9.12):
        lining.box((0,y,2.13),(2.18,.089,1.85))
    for side in (-1,1):
        lamps.box((side*.58,0,2.948),(.10,18.1,.035))
        lining.box((side*1.07,0,1.64),(.16,17.32,.31))
        for y in WINDOWS:
            if cab*y>7.9:
                continue
            lamp_width = .56 if abs(y)<8 else .34
            lining.box((side*.98,y,2.63),(.10,lamp_width+.09,.062))
            lamps.box((side*.92,y,2.599),(.03,lamp_width,.019))
        for y in (-5.23,-.63,3.64,8.01):
            seats.box((side*.88,y,1.61),(.47,2.0,.14))
            seats.box((side*1.075,y,1.82),(.16,2.0,.33))
            trim.bar((side*.66,y-1.01,1.25),(side*.66,y-1.01,2.81),.014,6)
        for y in (-7.6,-4.10,-.45,3.10,5.75,8.21):
            # Soft baked falloff keeps the same warm bounce in both runtime scenes.
            center = (side*1.53,y,.261)
            rim = [(center[0]+.69*math.cos(i*math.tau/12),y+.97*math.sin(i*math.tau/12),.261) for i in range(12)]
            for j in range(12):
                spill.face((center,rim[j],rim[(j+1)%12]),(.33,0.,0.))
    for name,part in parts.items():
        if part.faces:
            obj = part.object(name,mats[PART_MATERIAL[name]],collection,car)
            if name in ('Cabin panes','Cabin spill on ballast'):
                obj.visible_shadow = False
    return car


def scene_box(coll, name, mat, center, size):
    box = Part()
    box.box(center,size)
    return box.object(name,mat,coll)


def light(coll, name, position, aim, color, power, size):
    data = bpy.data.lights.new(name,'AREA')
    data.shape = 'DISK'
    data.size, data.color, data.energy = size,color,power
    obj = bpy.data.objects.new(name,data)
    coll.objects.link(obj)
    obj.location = position
    obj.rotation_euler = (Vector(aim)-obj.location).to_track_quat('-Z','Y').to_euler()


def stage(scene, cars, mats):
    lead,coach,tail = cars
    tail.location.y = -20.
    coach.location.y = -43.
    stage_set = bpy.data.collections.new('Wet railway lighting and track')
    scene.collection.children.link(stage_set)
    ballast,_ = material('Damp basalt bed',(.078,.092,.10),.76)
    timber,_ = material('Rain-soaked sleepers',(.091,.074,.054),.77)
    platform,_ = material('Damp platform concrete',(.12,.143,.16),.61,.05)
    tree = platform.node_tree
    shader = tree.nodes.get('Principled BSDF')
    coords = tree.nodes.new('ShaderNodeTexCoord')
    grit = tree.nodes.new('ShaderNodeTexNoise')
    grit.inputs['Scale'].default_value = 7.7
    ramp = tree.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (.075,.091,.112,1.)
    ramp.color_ramp.elements[1].color = (.15,.175,.203,1.)
    bump = tree.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = .31
    bump.inputs['Distance'].default_value = .016
    tree.links.new(coords.outputs['Object'],grit.inputs['Vector'])
    tree.links.new(grit.outputs['Fac'],ramp.inputs[0])
    tree.links.new(grit.outputs['Fac'],bump.inputs['Height'])
    tree.links.new(ramp.outputs[0],shader.inputs['Base Color'])
    tree.links.new(bump.outputs['Normal'],shader.inputs['Normal'])
    scene_box(stage_set,'Track bed',ballast,(0,-16,-.09),(5,65,.16))
    scene_box(stage_set,'Stone apron',platform,(0,-16,-.22),(55,120,.24))
    for x in (-.65,.65):
        scene_box(stage_set,'Rail head',mats['tread'],(x,-16,.19),(.072,65,.12))
    sleepers = Part()
    for i in range(118):
        sleepers.box((0,14-.52*i,.085),(1.88,.204,.17))
    sleepers.object('Track sleepers',timber,stage_set)
    scene_box(stage_set,'Opposite platform edge',platform,(4.2,-15,.24),(2.2,57,.48))
    scene_box(stage_set,'Platform yellow safety line',mats['band edge'],(3.45,-15,.485),(.08,57,.013))
    for y in (12,-2,-16,-30):
        scene_box(stage_set,'Catenary mast',mats['roof'],(4.85,y,3.3),(.16,.16,6.6))
        scene_box(stage_set,'Catenary bracket',mats['roof'],(2.44,y,5.56),(4.85,.075,.08))
    scene_box(stage_set,'Contact wire',mats['roof'],(0,-12,5.30),(.022,63,.026))
    for y in (10,-6,-24,-35):
        scene_box(stage_set,'Storm-side building',platform,(13,y,6.6),(11,13,13.2))
    for y in (6.4,2.0,-2.6,-7.1,-13.6,-18.0,-22.6,-27.1):
        light(stage_set,'Cabin bounce on the wet track',(-1.16,y,2.45),(-2.28,y,.21),(.76,.87,1.),13.,.77)
    light(stage_set,'Cold sky reflection',(-8,6,11),(0,0,1.3),(.58,.76,1.),1480.,12.)
    light(stage_set,'Platform shelter fill',(-3,-10,7),(0,-7,1.0),(.71,.80,.90),890.,9.5)
    light(stage_set,'Weak warm station practical',(5,7,5),(0,1,1.6),(1.,.66,.39),315.,5.)
    world = bpy.data.worlds.new('Storm ambience')
    world.use_nodes = True
    world.node_tree.nodes.get('Background').inputs['Color'].default_value = (.16,.23,.34,1.)
    world.node_tree.nodes.get('Background').inputs['Strength'].default_value = .30
    scene.world = world
    data = bpy.data.cameras.new('Trackside camera')
    camera = bpy.data.objects.new(data.name,data)
    stage_set.objects.link(camera)
    camera.location = (-11.8,18.7,2.93)
    camera.rotation_euler = (Vector((.05,3.8,1.91))-camera.location).to_track_quat('-Z','Y').to_euler()
    data.lens = 40
    scene.camera = camera
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 40
    scene.cycles.use_denoising = True
    scene.render.resolution_x,scene.render.resolution_y = 1920,1080
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = 'AgX'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--still',type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = 'Commuter train in storm light'
    stock = bpy.data.collections.new('Editable commuter stock')
    scene.collection.children.link(stock)
    with TemporaryDirectory(prefix='commuter-stock-') as folder:
        mats = palette(Path(folder))
        cars = []
        build_car(stock,cars,'Lead cab',mats,1,True)
        build_car(stock,cars,'Intermediate coach',mats,0)
        build_car(stock,cars,'Tail cab',mats,-1)
        for obj in stock.objects:
            obj.select_set(True)
        path = HERE/'3d'/'commuter-train.glb'
        bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,
                                  export_vertex_color='ACTIVE',export_lights=False)
        print(f'{path.name}: {path.stat().st_size/2**20:.2f} MiB',flush=True)
        stage(scene,cars,mats)
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'We will be okay - Commuter train.blend'),compress=True)
        if args.still:
            scene.render.filepath = str(args.still)
            bpy.ops.render.render(write_still=True)


if __name__=='__main__':
    main()
