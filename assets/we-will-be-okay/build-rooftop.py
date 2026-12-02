"""Light and export the approved Blender meadow. Blender 5.3, Z up, metres.
 
By default reopen the checked-in, packed scene and regenerate its runtime GLBs:
  blender -b --python-exit-code 1 --python assets/we-will-be-okay/build-rooftop.py
To rebuild the lighting from the original art source, append:
  -- --base "Overgrown rooftop - Blender scene.blend"
Use --stills DIRECTORY to render the three Cycles cameras, or --proof FILE for
a single low-resolution lighting check before exporting. The property Rain on
the Scene blends the native lights from sun (0) to overcast (1).
"""
from pathlib import Path
from tempfile import TemporaryDirectory
import argparse
import sys
import math as m
import random

import bpy
import numpy as np
import OpenImageIO as oiio
from mathutils import Vector


HERE = Path(__file__).resolve().parent
NAME = "overgrown-rooftop"
SOURCE = HERE.parents[1] / "We will be okay - Overgrown rooftop.blend"
R = random.Random(7204)
V = Vector
TAU = m.tau


def smooth(x):
    x = np.clip(x, 0, 1)
    return x*x*(3-2*x)


def sample(grid, x, y, cubic=False):
    """Periodic, bilinear lookup. Smooth interpolation for noise lattice values."""
    ix, iy = np.floor(x).astype(np.int32), np.floor(y).astype(np.int32)
    a, b = x-ix, y-iy
    if cubic:
        a, b = smooth(a), smooth(b)
    w, h = grid.shape[1], grid.shape[0]
    lo = (1-a)*grid[iy % h, ix % w] + a*grid[iy % h, (ix+1) % w]
    hi = (1-a)*grid[(iy+1) % h, ix % w] + a*grid[(iy+1) % h, (ix+1) % w]
    return ((1-b)*lo + b*hi).astype(np.float32)


def packed_jpeg(directory, name, rgb, normal=False):
    path = directory / (name + ".jpg")
    height, width = rgb.shape[:2]
    spec = oiio.ImageSpec(width, height, 3, oiio.UINT8)
    spec.attribute("CompressionQuality", 86)
    writer = oiio.ImageOutput.create(str(path))
    writer.open(str(path), spec)
    writer.write_image(np.ascontiguousarray(np.clip(rgb, 0, 255), dtype=np.uint8))
    writer.close()
    image = bpy.data.images.load(str(path))
    if normal:
        image.colorspace_settings.name = 'Non-Color'
    image.pack()
    image.filepath = "//" + path.name
    return image


def bake_atlas(directory, size, canopy):
    # Four guttered repeatable cells: concrete, oxidised enamel, foliage and wood.
    n = size//2
    y, x = np.mgrid[:n, :n].astype(np.float32) / n
    lattice = np.random.default_rng(191).random((256, 256), dtype=np.float32)
    def noise(f):
        return sample(lattice, x*f, y*f, True) - .5
    stains = noise(6) + .49*noise(14) + .22*noise(31)
    grit = noise(191) + .4*noise(421)
    metal = smooth((noise(11) + .6*noise(38) + .23*grit - .04)*5)
    vein = np.exp(-abs(x-.5)*160) + .42*np.exp(-abs(np.sin(19*y-9*abs(x-.5)))*12)
    grain = np.sin(310*x + 5*np.sin(10*y) + 14*noise(5))
    color = np.empty((size, size, 3), np.uint8)
    normal = np.empty_like(color)
    for cell, (tone, height) in enumerate((
        (210 + 48*stains + 21*grit, .65*grit + stains),
        (232 - 48*metal + 12*grit, .72*metal + .14*grit),
        (207 + 21*vein + 21*np.cos(3*x-1.5) + 8*noise(19), .23*vein),
        (200 + 19*grain + 38*noise(8) + 10*grit, .25*grain + .15*grit)
    )):
        # UV zero is bottom left; the image writer uses top-down rows.
        row, col = (1-cell//2)*n, (cell % 2)*n
        dst = np.s_[row:row+n, col:col+n]
        rgb = np.repeat(tone[:, :, None], 3, axis=2)
        if cell == 0:
            rgb[:, :, 2] -= 22*smooth(stains*3)
        if cell == 1:
            rgb[:, :, 1] -= 30*metal
            rgb[:, :, 2] -= 45*metal
        color[dst] = np.clip(rgb, 0, 255)
        dy, dx = np.gradient(height)
        slope = n/210
        length = np.sqrt(1 + (dx*slope)**2 + (dy*slope)**2)
        normal[dst] = 127.5 + 127.5*np.stack((-dx*slope, dy*slope, np.ones_like(dx)), axis=2)/length[:, :, None]
    # The concrete cell is a top-down Cycles bake of this exact roof. It carries
    # the cloud opening, leaf occlusion and contact shadows down to the web tiers.
    sun,rain=canopy
    step=sun.shape[0]//n
    color[n:, :n]=sun[::step, ::step][:n,:n]
    color[:n, n:]=rain[::step, ::step][:n,:n]
    return (packed_jpeg(directory, f"Rooftop pigments {size}", color),
            packed_jpeg(directory, f"Rooftop relief {size}", normal, True))


def tint(hexcode):
    return tuple(int(hexcode[i:i+2], 16) for i in (0, 2, 4))


def shade(color, f):
    return tuple(min(255, channel*f) for channel in color)


class Mesh:
    """Corner colours and atlas UVs keep thin leaves/iron legible at grazing angles."""
    def __init__(self, tile=0):
        self.tile = tile
        self.vertices, self.polys, self.colors, self.uvs = [], [], [], []

    def face(self, points, color, uv=None, colors=None):
        n = len(points)
        start = len(self.vertices)
        self.vertices.extend(tuple(p) for p in points)
        self.polys.append(tuple(range(start, start+n)))
        self.colors.extend(colors or [color]*n)
        uv = uv or [(0, 0), (1, 0), (1, 1), (0, 1)][:n]
        self.uvs.extend([((self.tile % 2+.018+.964*u)/2, (self.tile//2+.018+.964*v)/2) for u,v in uv])

    def box(self, center, size, color, angle=0):
        x, y, z = center
        w, d, h = (s/2 for s in size)
        c, s = m.cos(angle), m.sin(angle)
        points = [(x+a*c-b*s, y+a*s+b*c, z+t) for t in (-h, h)
                  for a,b in ((-w,-d),(w,-d),(w,d),(-w,d))]
        for ids in ((0,3,2,1),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7),(4,5,6,7)):
            self.face([points[i] for i in ids], color)

    def tube(self, path, radii, color, sides=6, patina=False):
        path = list(map(V, path))
        axis = (path[-1]-path[0]).normalized()
        ref = V((1,0,0)) if abs(axis.x)<.85 else V((0,1,0))
        rings = []
        for i,p in enumerate(path):
            d = (path[min(i+1,len(path)-1)]-path[max(0,i-1)]).normalized()
            a = d.cross(ref).normalized()
            b = d.cross(a)
            rings.append([p+radii[i]*(a*m.cos(TAU*j/sides)+b*m.sin(TAU*j/sides)) for j in range(sides)])
        for i in range(len(path)-1):
            band = R.choice(IRON) if patina and R.random()<.45 else color
            for j in range(sides):
                k = (j+1) % sides
                c = R.choice(IRON) if patina and R.random()<.16 else band
                self.face((rings[i][j],rings[i][k],rings[i+1][k],rings[i+1][j]), c)
        for ring in (rings[0][::-1], rings[-1]):
            for j in range(1, sides-1):
                self.face((ring[0],ring[j],ring[j+1]), color)

    def data(self, name, material):
        data = bpy.data.meshes.new(name)
        data.from_pydata(self.vertices, [], self.polys)
        data.materials.append(material)
        attr = data.color_attributes.new(name="Pigment", type='BYTE_COLOR', domain='CORNER')
        rgba = np.ones((len(self.colors),4), np.float32)
        rgba[:, :3] = np.asarray(self.colors)/255
        attr.data.foreach_set("color_srgb", rgba.ravel())
        data.uv_layers.new(name="Pigment atlas").data.foreach_set("uv", np.asarray(self.uvs, np.float32).ravel())
        data.update()
        return data


IRON = list(map(tint, ("614538","975331","4b4d46","ad633a","54483a","677568")))


def collection(label):
    coll = bpy.data.collections.new(label)
    bpy.context.scene.collection.children.link(coll)
    return coll


def obj(coll, name, data, loc=(0,0,0), angle=0, scale=1, parent=None):
    o = bpy.data.objects.new(name, data)
    coll.objects.link(o)
    o.parent = parent
    o.location = loc
    o.rotation_euler.z = angle
    o.scale = (scale,)*3 if isinstance(scale, (float,int)) else scale
    return o


def material(name, roughness, metallic=0, atlas=True):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, link = mat.node_tree.nodes, mat.node_tree.links.new
    bsdf = nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    col = nodes.new("ShaderNodeVertexColor")
    col.layer_name = "Pigment"
    if atlas:
        tex = nodes.new("ShaderNodeTexImage")
        tex.name = "Colour atlas"
        mix = nodes.new("ShaderNodeMixRGB")
        mix.blend_type = 'MULTIPLY'
        mix.inputs[0].default_value = 1
        link(tex.outputs[0], mix.inputs[1])
        link(col.outputs[0], mix.inputs[2])
        link(mix.outputs[0], bsdf.inputs["Base Color"])
        tex = nodes.new("ShaderNodeTexImage")
        tex.name = "Normal atlas"
        bump = nodes.new("ShaderNodeNormalMap")
        bump.inputs["Strength"].default_value = .48
        link(tex.outputs[0], bump.inputs["Color"])
        link(bump.outputs[0], bsdf.inputs["Normal"])
    else:
        link(col.outputs[0], bsdf.inputs["Base Color"])
    return mat


def blade(g, base, delta, width, color, arch=.03, broad=False):
    """Fold along the midrib. Serried leaflets and grasses share this small cage."""
    base, delta = V(base), V(delta)
    side = V((-delta.y,delta.x,0)).normalized()
    mid = base + delta*.48 + V((0,0,arch))
    root, tip = base, base+delta
    l, r = mid+side*width, mid-side*width
    keel = mid+V((0,0,.32*width))
    dark, bright = shade(color,.64), shade(color,1.10)
    for pts, colors, uv in (
        ((root,r,keel),(dark,color,bright),((.5,0),(1,.52),(.5,.52))),
        ((root,keel,l),(dark,bright,color),((.5,0),(.5,.52),(0,.52))),
        ((keel,r,tip),(bright,color,bright),((.5,.52),(1,.52),(.5,1))),
        ((l,keel,tip),(color,bright,bright),((0,.52),(.5,.52),(.5,1)))
    ):
        g.face(pts, color, uv, colors)
    if broad:  # two basal lobes of a heart-shaped climbing leaf
        for sign in (-1,1):
            shoulder = root+sign*side*width*.62-delta*.11
            g.face((root, shoulder, mid+sign*side*width), color)


FERN = list(map(tint, ("517e51","739b54","8ea657","648b46","488368")))


def fern():
    g = Mesh(2)
    for i in range(8):
        a = TAU*(i+R.uniform(-.28,.28))/8
        d, side = V((m.cos(a),m.sin(a),0)), V((-m.sin(a),m.cos(a),0))
        length, h = R.uniform(.32,.60), R.uniform(.22,.46)
        def spine(t):
            return length*t*d + V((0,0,h*m.sin(1.98*t)))
        path = [spine(k/6) for k in range(7)]
        g.tube(path, [.005*(1-k/7)+.001 for k in range(7)], tint("718844"), 3)
        color = R.choice(FERN)
        for k in range(1,11):
            t = k/11
            for s in (-1,1):
                reach = length*.22*(.28+m.sin(m.pi*t)**.78)*(1-.55*t)
                delta = side*(s*reach) + d*(.045+.46*reach) + V((0,0,.012))
                blade(g, spine(t+.012*s), delta, reach*.20, shade(color,.9+.22*t), .012)
        blade(g, spine(.93), d*.07+V((0,0,-.01)), .012, color, .005)
    return g


def blossom(g, center, radius, facing, petals):
    center = V(center)
    axis = V(facing).normalized()
    a = axis.cross(V((0,1,0))).normalized()
    b = axis.cross(a)
    yellow = R.choice(["ffc63c","f4be38","ffda53","f3ac28"])
    for i in range(petals):
        theta = TAU*i/petals
        d = a*m.cos(theta)+b*m.sin(theta)
        s = a*(-m.sin(theta))+b*m.cos(theta)
        curl = axis*radius
        base = center+d*.09*radius
        l, r = center+radius*(d*.55+s*.40)+curl*.14, center+radius*(d*.55-s*.40)+curl*.14
        mid = center+d*radius*.65+curl*.10
        p = center+d*radius+curl*.34
        for pts, col in (
            ((base,r,mid,l),"ed9d21"),
            ((l,mid,p,p+s*radius*.26-d*radius*.07),yellow),
            ((mid,r,p-s*radius*.29-d*radius*.09,p),yellow),
        ):
            g.face(pts, tint(col))
    g.tube([center+axis*.001,center+axis*(.19*radius)], [radius*.24,radius*.19], tint("935b18"), 8)
    for j in range(7):
        theta = TAU*j/7
        v = a*m.cos(theta)+b*m.sin(theta)
        w = axis.cross(v)
        p = center+axis*(radius*.21)+v*radius*.13
        g.face((p-w*radius*.04,p+w*radius*.04,p+v*.09*radius), tint("ffe470"))


def flowers(kind):
    g = Mesh(2)
    for j in range(3):
        a = TAU*j/3+R.uniform(-.33,.33)
        top = V((.18*m.cos(a),.18*m.sin(a),R.uniform(.32,.57)))
        mid = top*.55+V((.045,-.012,0))
        g.tube([(0,0,0), mid, top], [.006,.0045,.003], tint("728344"), 4)
        for k in range(3):
            angle = a+2.2*k
            blade(g, mid* (.45+k*.38), (.11*m.cos(angle),.11*m.sin(angle),.046), .021,
                  R.choice(FERN), .019)
        blossom(g, top, R.uniform(.035,.053), (.48*m.cos(a),.65*m.sin(a)-.34,.78), 5+kind)
    return g


POOL = (1.72, 4.16, .18)
# Endpoints and width in metres. The distant ends project onto different
# patches of the painted opening. Emitters, light pools and web rays share them.
SHAFTS = [
    ((1.56,3.9,-.30),(6.34,53,24.8),.78,1.06,.108),
    ((2.48,4.8,-.26),(5.71,51,24.1),.32,.50,.105),
    ((.62,5.0,-.20),(5.35,52,24.6),.28,.33,.071),
]
PUDDLES = [(1.52,3.00,.69,.46), (.72,2.33,.30,.17)]
FLOWER_CAM = ((2.94,5.77,1.34),(3.64,7.08,1.11))
CANOPY_MIN = (-5,-3)
CANOPY_SIZE = 13


def vertices(mesh):
    a = np.empty(len(mesh.vertices)*3,np.float32)
    mesh.vertices.foreach_get('co',a)
    return a.reshape(-1,3)


def pigment(mesh):
    a = np.empty(len(mesh.vertices)*4,np.float32)
    mesh.color_attributes['tint'].data.foreach_get('color',a)
    return a.reshape(-1,4)[:,:3]


def image_bytes(image, directory):
    path = directory / Path(image.filepath).name
    path.write_bytes(image.packed_file.data)
    inp = oiio.ImageInput.open(str(path))
    rgb = inp.read_image(format=oiio.UINT8)[:,:,:3].copy()
    inp.close()
    return rgb


def drive(socket_or_light, prop, sun, rain):
    f = socket_or_light.driver_add(prop).driver
    variable = f.variables.new()
    variable.name = 'rain'
    variable.targets[0].id_type = 'SCENE'
    variable.targets[0].id = bpy.context.scene
    variable.targets[0].data_path = '["Rain"]'
    f.expression = f'{sun} + ({rain-sun}) * rain'


def plain(name, color, rough, metal=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    p = mat.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*color,1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    return mat


def petal_heads(o):
    """Open the source flower discs into five overlapping cupped petals at their original stems."""
    old = o.data
    heads = vertices(old).reshape(-1,11,3)
    centers = heads[:,0]
    edge = heads[:,1:] - centers[:,None]
    radius = np.linalg.norm(edge[:,:,:2],axis=2).max(axis=1) * 1.28
    angle = np.arctan2(edge[:,0,1],edge[:,0,0]) + centers[:,0]*2
    colors = pigment(old).reshape(-1,11,3)[:,1]
    verts, faces, tint_rgb = [], [], []
    for petal in range(5):
        theta = angle + TAU*petal/5
        d = np.column_stack((np.cos(theta),np.sin(theta),.3*np.sin(theta+.4)))
        side = np.column_stack((-np.sin(theta),np.cos(theta),np.zeros(len(theta))))
        for u,v,h,k in ((.09,0,.04,.33),(.50,-.35,.15,.82),(.92,-.29,.34,1.05),
                        (1.05,.03,.43,1.17),(.87,.34,.32,1.02),(.46,.34,.14,.95),(.58,0,.09,.86)):
            offset = d*u + side*v + np.array([0,0,h])
            verts.append(centers + radius[:,None]*offset)
            tint_rgb.append(colors*k)
        for ids in ((0,1,6),(1,2,3,6),(6,3,4,5),(0,6,5)):
            faces.extend([tuple(int(j*35+petal*7+i) for i in ids) for j in range(len(centers))])
    mesh=bpy.data.meshes.new(o.name+' cupped corollas')
    coords=np.stack(verts,axis=1).reshape(-1,3)
    mesh.from_pydata(coords.tolist(),[],faces)
    mesh.materials.append(old.materials[0])
    attr=mesh.color_attributes.new('tint','BYTE_COLOR','POINT')
    rgba=np.ones((len(coords),4),np.float32)
    rgba[:,:3]=np.stack(tint_rgb,axis=1).reshape(-1,3)
    attr.data.foreach_set('color',rgba.ravel())
    o.data=mesh
    bpy.data.meshes.remove(old)


def puddle_radius(dx,dy):
    a=np.arctan2(dy,dx)
    return 1+.11*np.sin(3*a+.6)+.06*np.cos(7*a+.2)


def clear_catchments():
    for name,stride in [('Grass',10),('Weeds',8),('Yellow flowers stems',8),
                        ('White flowers stems',8),('Yellow flowers heads',11),('White flowers heads',11)]:
        mesh=bpy.data.objects[name].data
        arr=vertices(mesh).reshape(-1,stride,3)
        roots=arr[:,0]
        for x,y,rx,ry in PUDDLES:
            dx,dy=(roots[:,0]-x)/rx,(roots[:,1]-y)/ry
            inside=np.hypot(dx,dy) < puddle_radius(dx,dy)*1.05
            arr[inside,:,2]-=2.0
        mesh.vertices.foreach_set('co',arr.ravel())
        mesh.update()


def ray_volume(i, foot, top, near_radius, far_radius, gain, coll):
    # A bounded, feathered volume integrated by Cycles. Object coordinates are
    # unit-radius cross sections; radiance tapers to zero before the silhouette.
    foot,top=V(foot),V(top)
    length=(top-foot).length
    bpy.ops.mesh.primitive_cone_add(vertices=36,radius1=near_radius,radius2=far_radius,depth=length)
    beam=bpy.context.object
    beam.name=f'Sun shaft {i}'
    for old in list(beam.users_collection):
        old.objects.unlink(beam)
    coll.objects.link(beam)
    beam.location=(foot+top)*.5
    beam.rotation_euler=(top-foot).to_track_quat('Z','Y').to_euler()
    beam['foot']=list(foot)
    beam['top']=list(top)
    beam['radii']=[near_radius,far_radius]
    beam['gain']=gain
    mat=bpy.data.materials.new(beam.name)
    mat.use_nodes=True
    nodes,link=mat.node_tree.nodes,mat.node_tree.links.new
    output=nodes.get('Material Output')
    nodes.remove(nodes.get('Principled BSDF'))
    coords=nodes.new('ShaderNodeTexCoord')
    xy=nodes.new('ShaderNodeVectorMath')
    xy.operation='MULTIPLY'
    xy.inputs[1].default_value=(1,1,0)
    link(coords.outputs['Object'],xy.inputs[0])
    radius=nodes.new('ShaderNodeVectorMath')
    radius.operation='LENGTH'
    link(xy.outputs[0],radius.inputs[0])
    ramp=nodes.new('ShaderNodeMapRange')
    ramp.interpolation_type='SMOOTHERSTEP'
    ramp.inputs['From Min'].default_value=0
    ramp.inputs['From Max'].default_value=min(near_radius,far_radius)*.99
    ramp.inputs['To Min'].default_value=1
    ramp.inputs['To Max'].default_value=0
    link(radius.outputs['Value'],ramp.inputs['Value'])
    power=nodes.new('ShaderNodeMath')
    power.operation='MULTIPLY'
    # Feather the distant end into the silver lining; avoid a luminous end cap.
    sep=nodes.new('ShaderNodeSeparateXYZ')
    link(coords.outputs['Generated'],sep.inputs[0])
    fall=nodes.new('ShaderNodeMapRange')
    fall.interpolation_type='SMOOTHERSTEP'
    fall.inputs['From Min'].default_value=.19
    fall.inputs['From Max'].default_value=1.
    fall.inputs['To Min'].default_value=1.
    fall.inputs['To Max'].default_value=0.
    link(sep.outputs['Z'],fall.inputs[0])
    envelope=nodes.new('ShaderNodeMath')
    envelope.operation='MULTIPLY'
    link(ramp.outputs[0],envelope.inputs[0])
    link(fall.outputs[0],envelope.inputs[1])
    link(envelope.outputs[0],power.inputs[0])
    drive(power.inputs[1],'default_value',gain,0)
    vol=nodes.new('ShaderNodeVolumePrincipled')
    vol.inputs['Density'].default_value=0
    vol.inputs['Emission Color'].default_value=(1,.79,.45,1)
    link(power.outputs[0],vol.inputs['Emission Strength'])
    link(vol.outputs['Volume'],output.inputs['Volume'])
    beam.data.materials.append(mat)
    beam.visible_shadow=False


def grade_sky(directory):
    sky=bpy.data.objects['Painted sky']
    mat=sky.active_material
    node=next(n for n in mat.node_tree.nodes if n.type=='TEX_IMAGE')
    original=node.image
    original.use_fake_user=True
    rgb=image_bytes(original,directory)
    h,w=rgb.shape[:2]
    az=np.linspace(-80,80,w,dtype=np.float32)[None,:]
    el=np.degrees(np.arctan2(np.linspace(540,-90,h,dtype=np.float32)[:,None],300))
    rim=np.sqrt(((az-1)/13)**2+((el-27)/3.9)**2)
    rim=np.exp(-((rim-1.02)/.43)**2)
    shell=np.exp(-((az-6)/20)**2-((el-22)/10)**2)
    luma=rgb.mean(axis=2)/255
    glint=np.exp(-((az-6.25)/4.2)**2-((el-24.8)/1.3)**2)
    for i,tone in enumerate((72,44,9)):
        rgb[:,:,i]=np.clip(rgb[:,:,i]*(.94+.06*luma) + tone*(.8*rim+.35*shell)*luma + (112,88,51)[i]*glint,0,255)
    node.image=packed_jpeg(directory,'Opening in the cloud deck',rgb)
    sky.visible_glossy=True
    emission=next(n for n in mat.node_tree.nodes if n.type=='EMISSION')
    drive(emission.inputs['Strength'],'default_value',.83,.42)
    # Complete the arc behind the authored north-facing panorama with muted
    # mirrored edge clouds. All three cameras face the unmodified front arc.
    radius=300
    v,f,uv=[],[],[]
    for i in range(81):
        a=m.radians(80+200*i/80)
        u=.997 if i==0 else .5+.495*m.cos(m.pi*i/80)
        for z,t in ((-900,0),(-90,0),(540,1),(2500,1)):
            v.append((.3+radius*m.sin(a),.2+radius*m.cos(a),.62+z))
            uv.append((u,t))
        if i:
            for j in range(3):
                n=4*(i-1)+j
                f.append((n,n+4,n+5,n+1))
    mesh=bpy.data.meshes.new('Sky return')
    mesh.from_pydata(v,[],f)
    mesh.materials.append(mat)
    ly=mesh.uv_layers.new()
    for loop in mesh.loops:
        ly.data[loop.index].uv=uv[loop.vertex_index]
    ret=obj(collection('Sky return'), 'Southern sky',mesh)
    for key in ('visible_shadow','visible_diffuse','visible_transmission','visible_volume_scatter'):
        setattr(ret,key,False)
    return sky


def native_details():
    coll=collection('New growth and standing water')
    plant_mat=material('Flower bank',.60,atlas=False)
    g=fern()
    data=g.data('Young ferns',plant_mat)
    for i in range(46):
        x,y=R.choice([(-1.37,3.3),(3.53,7.17),(4.35,6.71),(-1.64,6.15)])
        obj(coll,'Lady fern',data,(x+R.uniform(-.45,.45),y+R.uniform(-.5,.5),.08),
            R.uniform(0,TAU),R.uniform(.92,1.75))
    data=flowers(0).data('Buttercup calyx and stamens',plant_mat)
    for i in range(42):
        x,y=(3.63,7.26) if i<22 else (1.72,4.53)
        flower=obj(coll,'Buttercup',data,(x+R.uniform(-.58,.58),y+R.uniform(-.42,.44),.035),
            R.uniform(0,TAU),R.uniform(1.19,1.89))
        if i<22:
            flower.scale.z *= 1.64
    water=Mesh()
    for x,y,rx,ry in PUDDLES:
        ring=[]
        for j in range(80):
            a=j*TAU/80
            r=float(puddle_radius(m.cos(a),m.sin(a)))
            ring.append((x+r*rx*m.cos(a),y+r*ry*m.sin(a),.016))
        for j,p in enumerate(ring):
            water.face(((x,y,.016),p,ring[(j+1)%80]),tint('758a85'))
    wet=plain('Puddle',(.045,.077,.073),.085,.26)
    p=wet.node_tree.nodes['Principled BSDF']
    p.inputs['Coat Weight'].default_value=.75
    p.inputs['Coat Roughness'].default_value=.055
    obj(coll,'Standing water',water.data('Rain catchments',wet))
    iron=bpy.data.materials['Rusted iron']
    g=Mesh(1)
    g.box((1.98,3.1,.018),(.30,.38,.026),tint('454e46'))
    for j in range(7):
        g.box((1.98,2.95+.050*j,.043),(.27,.016,.023),tint('766951'))
    obj(coll,'Grated scupper',g.data('Cast drain',iron))
    g=Mesh(1)
    g.box((4.46,6.35,.43),(.74,.57,.81),tint('71837c'))
    g.box((4.46,6.35,.85),(.79,.62,.055),tint('798681'))
    for j in range(9):
        g.box((4.46,6.05,.24+.057*j),(.57,.06,.022),tint('344747'))
    obj(coll,'Louvred intake',g.data('Intake box',material('Aged zinc',.57,.28,False)))
    crack=Mesh()
    for i in range(3):
        p=V((1.2+.25*i,2.85+.23*i,.004))
        for j in range(8):
            q=p+V((R.uniform(.03,.10),R.uniform(-.10,.03),0))
            w=V((0,.0035*(1-j/9),0))
            crack.face((p-w,q-w,q+w,p+w),tint('353a35'))
            p=q
    obj(coll,'Cracked screed',crack.data('Runoff cracks',plain('Crevice',(.05,.055,.05),.9)))


def set_camera(coll,name,eye,aim,lens):
    c=obj(coll,name,bpy.data.cameras.new(name),eye)
    c.data.lens=lens
    c.data.clip_end=1200
    c.rotation_euler=(V(aim)-c.location).to_track_quat('-Z','Y').to_euler()
    return c


def motion_fields(tree):
    """Build scalar fields for both the native displacement and cloud UVs."""
    def assign(socket, value):
        if isinstance(value, bpy.types.NodeSocket):
            tree.links.new(value, socket)
        else:
            socket.default_value = value

    def math(operation, *values):
        node = tree.nodes.new('ShaderNodeMath')
        node.operation = operation
        for socket, value in zip(node.inputs, values):
            assign(socket, value)
        return node.outputs[0]

    def vector(*values):
        node = tree.nodes.new('ShaderNodeCombineXYZ')
        for socket, value in zip(node.inputs, values):
            assign(socket, value)
        return node.outputs[0]

    return math, vector


def native_cloud_motion(scene):
    tree = bpy.data.materials['Painted sky'].node_tree
    texture = next(n for n in tree.nodes if n.type == 'TEX_IMAGE')
    uv = tree.nodes.new('ShaderNodeTexCoord').outputs['UV']
    split = tree.nodes.new('ShaderNodeSeparateXYZ')
    tree.links.new(uv, split.inputs[0])
    u, v = split.outputs[:2]
    math, vector = motion_fields(tree)
    x = math('DIVIDE', math('SUBTRACT', u, .50625), .107)
    y = math('DIVIDE', math('SUBTRACT', v, .3855), .092)
    radius = math('SQRT', math('ADD', math('MULTIPLY', x, x), math('MULTIPLY', y, y)))

    def smoothstep(value, lo, hi):
        node = tree.nodes.new('ShaderNodeMapRange')
        node.interpolation_type = 'SMOOTHSTEP'
        node.inputs['From Min'].default_value = lo
        node.inputs['From Max'].default_value = hi
        tree.links.new(value, node.inputs['Value'])
        return node.outputs[0]

    bank = smoothstep(radius, .86, 1.68)
    fps = scene.render.fps / scene.render.fps_base
    offset = []
    for coordinate, amplitude, speed in ((u,-.029,.17),(v,-.009,.21)):
        movement = tree.nodes.new('ShaderNodeValue')
        movement.label = 'Cloud-bank drift'
        movement.outputs[0].driver_add('default_value').driver.expression = (
            f'{amplitude}*sin((frame-1)*{speed/fps})')
        edge = smoothstep(math('MINIMUM', coordinate, math('SUBTRACT', 1., coordinate)), 0., .07)
        offset.append(math('ADD', coordinate, math('MULTIPLY', movement.outputs[0], math('MULTIPLY', bank, edge))))
    tree.links.new(vector(*offset), texture.inputs['Vector'])


def add_native_motion():
    scene = bpy.context.scene
    if scene.get('rooftop_motion'):
        return False
    tree = bpy.data.node_groups.new('Meadow wind', 'GeometryNodeTree')
    for direction in ('INPUT', 'OUTPUT'):
        tree.interface.new_socket(name='Geometry', in_out=direction, socket_type='NodeSocketGeometry')
    inputs = tree.nodes.new('NodeGroupInput')
    output = tree.nodes.new('NodeGroupOutput')
    point = tree.nodes.new('GeometryNodeInputPosition')
    split = tree.nodes.new('ShaderNodeSeparateXYZ')
    tree.links.new(point.outputs[0], split.inputs[0])
    x, y, z = split.outputs
    time = tree.nodes.new('GeometryNodeInputSceneTime').outputs['Seconds']
    math, vector = motion_fields(tree)
    phase = math('SUBTRACT', math('MULTIPLY', x, 1.55), math('MULTIPLY', y, .82))
    main = math('SINE', math('SUBTRACT', phase, math('MULTIPLY', time, 2.)))
    detail = math('SINE', math('SUBTRACT', math('MULTIPLY', phase, .63), math('MULTIPLY', time, 3.67)))
    gust = math('ADD', math('MULTIPLY', main, .44), math('MULTIPLY', detail, .23))
    height = math('MINIMUM', 1.5, math('MAXIMUM', z, 0.))
    sway = math('MULTIPLY', math('MULTIPLY', height, height), math('MULTIPLY', gust, .25))
    displacement = vector(sway, math('MULTIPLY', sway, -.44), math('MULTIPLY', math('ABSOLUTE', sway), -.20))
    bend = tree.nodes.new('GeometryNodeSetPosition')
    tree.links.new(inputs.outputs['Geometry'], bend.inputs['Geometry'])
    tree.links.new(displacement, bend.inputs['Offset'])
    tree.links.new(bend.outputs[0], output.inputs['Geometry'])
    for item in scene.objects:
        if item.name in {'Grass','Weeds','Foreground leaves'} or item.name.startswith(
            ('Yellow flowers','White flowers','Buttercup','Lady fern')
        ):
            wind = item.modifiers.new('Wind in the meadow', 'NODES')
            wind.node_group = tree
    native_cloud_motion(scene)
    scene['rooftop_motion'] = True
    scene.frame_set(scene.frame_current)
    return True


def prepare_native(directory):
    scene=bpy.context.scene
    scene['Rain']=0.0
    scene.id_properties_ui('Rain').update(min=0.,max=1.,description='0: sun through the cloud opening. 1: cool overcast.')
    scene['rooftop_revision']=2
    clear_catchments()
    for name in ('Yellow flowers heads','White flowers heads'):
        petal_heads(bpy.data.objects[name])
    native_details()
    coll=collection('Passing shower')
    rain=Mesh()
    for _ in range(1400):
        p=V((R.uniform(-3,6),R.uniform(.7,10),R.uniform(.05,3.6)))
        tip=p+V((.023,.001,.10))*R.uniform(.65,1.38)
        rain.face((p,p+V((.0024,0,0)),tip),(160,187,201))
    drop=plain('Falling rain',(.53,.67,.80),.2)
    nodes=drop.node_tree.nodes
    mix=nodes.new('ShaderNodeMixShader')
    drive(mix.inputs[0],'default_value',0,.24)
    drop.node_tree.links.new(nodes.new('ShaderNodeBsdfTransparent').outputs[0],mix.inputs[1])
    shine=nodes.new('ShaderNodeEmission')
    shine.inputs[0].default_value=(.58,.72,.88,1)
    drop.node_tree.links.new(shine.outputs[0],mix.inputs[2])
    drop.node_tree.links.new(mix.outputs[0],nodes['Material Output'].inputs[0])
    strokes=obj(coll,'Rain streaks',rain.data('Fine shower',drop))
    strokes.visible_shadow=False
    grade_sky(directory)
    coll=collection('Light through the cloud opening')
    original=scene.camera
    original.name='lowWide'
    original.data.clip_end=1200
    original.data.dof.use_dof=False
    set_camera(coll,'highWide',(-1.78,.28,2.32),(1.4,5.93,.53),23)
    close=set_camera(coll,'flowers',*FLOWER_CAM,44)
    close.data.dof.use_dof=True
    close.data.dof.focus_distance=(V(FLOWER_CAM[1])-close.location).length
    close.data.dof.aperture_fstop=4.8
    sun=bpy.data.objects['Sun']
    sun.data.color=(.65,.78,1)
    sun.data.angle=.12
    drive(sun.data,'energy',.38,.19)
    bg=scene.world.node_tree.nodes['Background']
    bg.inputs[0].default_value=(.26,.42,.78,1)
    drive(bg.inputs['Strength'],'default_value',.43,.62)
    for name,loc,aim,watts,spread in (
        ('Sunlit meadow',(1.9,16.7,7.0),POOL,42500,14.0),
        ('West edge of opening',(.20,16,7.1),(.52,5.05,.25),4900,7),
        ('Flower bank rim',(3.05,14.3,4.85),(3.63,7.26,1.10),6300,11)):
        lamp=bpy.data.lights.new(name,'SPOT')
        light=obj(coll,name,lamp,loc)
        light.rotation_euler=(V(aim)-light.location).to_track_quat('-Z','Y').to_euler()
        lamp.color=(1,.78,.45)
        lamp.spot_size=m.radians(spread)
        lamp.spot_blend=.70
        lamp.shadow_soft_size=.21
        drive(lamp,'energy',watts,0.)
    sheet=bpy.data.objects['Cloud shadows']
    sheet.location=(1.1,2.,-40.8)
    sheet.keyframe_insert(data_path='location',frame=1)
    sheet.location.x+=6.5
    sheet.location.y+=2.1
    sheet.keyframe_insert(data_path='location',frame=481)
    ramp=next(n for n in sheet.active_material.node_tree.nodes if n.type=='VALTORGB')
    ramp.color_ramp.elements[0].color=(.33,.33,.33,1)
    for i,params in enumerate(SHAFTS):
        ray_volume(i,*params,coll)
    haze=plain('Cool suspended moisture',(1,1,1),1)
    nodes=haze.node_tree.nodes
    nodes.remove(nodes.get('Principled BSDF'))
    vol=nodes.new('ShaderNodeVolumeScatter')
    vol.inputs['Density'].default_value=.0016
    vol.inputs['Color'].default_value=(.60,.74,.95,1)
    vol.inputs['Anisotropy'].default_value=.36
    haze.node_tree.links.new(vol.outputs[0],nodes['Material Output'].inputs['Volume'])
    g=Mesh()
    g.box((1,10,5),(24,45,14),(255,255,255))
    obj(coll,'Suspended moisture',g.data('Local haze',haze))
    p=bpy.data.materials['Rusted iron'].node_tree.nodes.get('Principled BSDF')
    p.inputs['Roughness'].default_value=.43
    p.inputs['Coat Weight'].default_value=.51
    drive(p.inputs['Coat Roughness'],'default_value',.22,.075)
    scene.render.engine='CYCLES'
    scene.view_settings.view_transform='AgX'
    scene.view_settings.look='AgX - Medium High Contrast'
    tree=bpy.data.node_groups.new('Wet highlight bloom','CompositorNodeTree')
    tree.interface.new_socket(name='Image',in_out='OUTPUT',socket_type='NodeSocketColor')
    layers=tree.nodes.new('CompositorNodeRLayers')
    glare=tree.nodes.new('CompositorNodeGlare')
    glare.inputs['Type'].default_value='Fog Glow'
    glare.inputs['Strength'].default_value=.10
    glare.inputs['Threshold'].default_value=1.25
    tree.links.new(layers.outputs['Image'],glare.inputs[0])
    tree.links.new(glare.outputs[0],tree.nodes.new('NodeGroupOutput').inputs[0])
    scene.compositing_node_group=tree
    scene.frame_set(1)
    scene.render.resolution_x,scene.render.resolution_y=1920,1080
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'
    scene.cycles.samples=24
    scene.cycles.use_denoising=True
    scene.cycles.max_bounces=5
    scene.cycles.volume_bounces=1
    scene.render.filepath='//rooftop.png'
    bpy.context.view_layer.update()


def gpu():
    prefs=bpy.context.preferences.addons['cycles'].preferences
    for backend in ('OPTIX','CUDA','HIP','METAL','ONEAPI'):
        try:
            prefs.compute_device_type=backend
            prefs.refresh_devices()
        except TypeError:
            continue
        devices=[d for d in prefs.devices if d.type==backend]
        if devices:
            for d in prefs.devices:
                d.use=d in devices
            bpy.context.scene.cycles.device='GPU'
            return
    bpy.context.scene.cycles.device='CPU'


def still(camera,path,width,samples,rain=0):
    scene=bpy.context.scene
    scene.camera=bpy.data.objects[camera]
    scene['Rain']=rain
    scene.frame_set(1)
    scene.render.resolution_x,scene.render.resolution_y=width,width*9//16
    scene.cycles.samples=samples
    scene.render.filepath=str(path)
    bpy.ops.render.render(write_still=True)

def bake_canopy(directory):
    """Orthographic Cycles light/AO bakes of the native meadow for both weather endpoints."""
    scene=bpy.context.scene
    previous=scene.camera
    gpu()
    data=bpy.data.cameras.new('Lightmap projection')
    cam=bpy.data.objects.new(data.name,data)
    scene.collection.objects.link(cam)
    cam.location=(CANOPY_MIN[0]+CANOPY_SIZE/2,CANOPY_MIN[1]+CANOPY_SIZE/2,14)
    data.type='ORTHO'
    data.ortho_scale=CANOPY_SIZE
    scene.camera=cam
    exclude=[o for o in scene.objects if o.name.startswith('Sun shaft') or
             o.name in {'Suspended moisture','Rain streaks','Painted sky','Southern sky'}]
    for o in exclude:
        o.hide_render=True
    bakes=[]
    for state in (0,1):
        scene['Rain']=float(state)
        scene.frame_set(1)
        scene.cycles.samples=10
        scene.render.resolution_x=scene.render.resolution_y=2048
        scene.render.filepath=str(directory/f'Canopy {state}.png')
        bpy.ops.render.render(write_still=True)
        inp=oiio.ImageInput.open(scene.render.filepath)
        bakes.append(inp.read_image(format=oiio.UINT8)[:,:,:3].copy())
        inp.close()
    for o in exclude:
        o.hide_render=False
    scene.camera=previous
    bpy.data.objects.remove(cam,do_unlink=True)
    scene['Rain']=0.
    scene.frame_set(1)
    return bakes


def rgb_bytes(linear_rgb):
    c=np.clip(linear_rgb,0.,1.)
    return np.uint8(np.round(255*np.where(c<=.0031308,12.92*c,1.055*c**(1/2.4)-.055)))


def linked_instances(name,prototypes,roots,scales,rotations,coll,ultra_fraction=0):
    # Parent shared meshes together so Blender writes EXT_mesh_gpu_instancing.
    parent=obj(coll,name,None)
    for i,(root,size,angle) in enumerate(zip(roots,scales,rotations)):
        data=prototypes[i%len(prototypes)]
        instance=obj(coll,name,data,root,float(angle),float(size),parent)
        if ultra_fraction and (i*7919%1009)/1009 < ultra_fraction:
            instance['ultra_detail']=True


def grass_lod(source,coll,mat,rng):
    gdata=source.objects['Grass'].data
    a=vertices(gdata).reshape(-1,10,3)
    c=pigment(gdata).reshape(-1,10,3)
    roots=a[:,0].copy()
    ids=np.flatnonzero(roots[:,2]>-.1)
    height=a[:,-1,2]-roots[:,2]
    prototypes=[]
    # Sample the original bent ribbons, base-to-tip tint and height field. Mix
    # several real blades in each tuft; only the repeated geometry goes to GPU.
    for j in range(6):
        g=Mesh(2)
        for idx in rng.choice(ids,24):
            stem=(a[idx]-roots[idx])/max(.1,height[idx])
            stem[:,:2]*=.91
            width=(stem[1::2]-stem[::2])*.48
            stem[1::2]+=width
            stem[::2]-=width
            stem+=np.array([*rng.uniform(-.16,.16,2),0])
            color=rgb_bytes(c[idx])
            for lo,hi in ((0,4),(4,8)):
                inds=[lo,lo+1,hi+1,hi]
                if hi==8:
                    inds=[lo,lo+1,hi]
                g.face(stem[inds],None,colors=color[inds].tolist())
        prototypes.append(g.data(f'Meadow tuft {j}',mat))
    idx=rng.choice(ids,len(ids)//33,replace=False)
    linked_instances('Bentgrass',prototypes,roots[idx],height[idx],rng.uniform(0,TAU,len(idx)),coll,.43)


def leaf_lod(source,name,coll,mat,rng,step):
    mesh=source.objects[name].data
    a=vertices(mesh).reshape(-1,8,3)
    c=pigment(mesh).reshape(-1,8,3)
    ids=np.flatnonzero(a[:,0,2]>-.2)
    proto=[]
    for j in range(5):
        g=Mesh(2)
        for n in range(3):
            k=rng.choice(ids)
            pts=a[k]-a[k,0]
            pts+=rng.uniform(-.033,.033,3)
            cols=rgb_bytes(c[k])
            for pair in ((0,1,7),(1,2,6,7),(2,3,5,6),(3,4,5)):
                inds=list(pair)
                g.face(pts[inds],None,colors=cols[inds].tolist())
        proto.append(g.data(f'{name} sprig {j}',mat))
    ids=rng.choice(ids,max(1,len(ids)//step),replace=False)
    linked_instances(name,proto,a[ids,0],rng.uniform(.87,1.27,len(ids)),rng.uniform(0,TAU,len(ids)),coll,.40)


def flower_lod(source,name,coll,mat,rng):
    stems=vertices(source.objects[name+' stems'].data).reshape(-1,8,3)
    ids=np.flatnonzero(stems[:,0,2]>-.1)
    proto=[]
    for j in range(3):
        g=Mesh(2)
        center=V((.034,.019,.55))
        g.tube([(0,0,0),(.028,.011,.30),center],[.0028,.002,.0016],tint('5c7d3c'),3)
        c0=len(g.colors)
        blossom(g,center,.020+j*.001,(.22,-.55,.84),5)
        if name.startswith('White'):
            for k in range(c0,len(g.colors)):
                r,green,b=g.colors[k]
                if r>180:
                    g.colors[k]=(224,228,204)
        proto.append(g.data(f'{name} flowering stem {j}',mat))
    ids=rng.choice(ids,len(ids)//3,replace=False)
    linked_instances(name,proto,stems[ids,0],np.maximum(.23,stems[ids,-1,2])/.55,
                     rng.uniform(0,TAU,len(ids)),coll,.43)


def uv_mesh(mesh,kind):
    """Bake coordinates for the meadow, with material cells for the hard surfaces."""
    if mesh.uv_layers:
        return
    uv=mesh.uv_layers.new(name='Surface atlas')
    pts=vertices(mesh)
    col=mesh.color_attributes.new('Pigment','BYTE_COLOR','POINT')
    tint_rgb=np.ones((len(pts),4),np.float32)
    if kind=='iron':
        rust=(np.sin(pts[:,0]*19+pts[:,2]*13+pts[:,1]*7)*.5+.5)
        tint_rgb[:,:3]=np.column_stack((.31+.24*rust,.30+.055*rust,.28-.075*rust))
    elif kind=='wall':
        tint_rgb[:,:3]=(.67,.66,.60)
    col.data.foreach_set('color_srgb',tint_rgb.ravel())
    for poly in mesh.polygons:
        for j,idx in enumerate(poly.loop_indices):
            x,y,z=pts[mesh.loops[idx].vertex_index]
            if kind=='ground':
                uv.data[idx].uv=((x-CANOPY_MIN[0])/CANOPY_SIZE/2,(y-CANOPY_MIN[1])/CANOPY_SIZE/2)
            else:
                a,b=((.04,.04),(.96,.04),(.96,.96),(.04,.96))[j%4]
                # Sheet metals use the oxide cell; concrete upstands use the neutral leaf relief.
                uv.data[idx].uv=((1+a)/2,b/2) if kind=='iron' else (a/2,(1+b)/2)


def runtime_scene(source):
    native=list(source.objects)
    scene=bpy.data.scenes.new('Overgrown rooftop for film')
    bpy.context.window.scene=scene
    scene.render.resolution_x,scene.render.resolution_y=1920,1080
    coll=collection('Web geometry')
    rng=np.random.default_rng(227)
    mats={k:material(n,r,m) for k,n,r,m in (
        ('grass','Botanical pigment',.68,0),('iron','Wet iron',.41,.29),
        ('ground','Canopy lightmap',.90,0),('wall','Cast concrete',.85,.02))}
    for n in ('lowWide','highWide','flowers'):
        original=source.objects[n]
        copy=original.copy()
        copy.data=original.data.copy()
        coll.objects.link(copy)
        # glTF cameras use data names after Blender resolves object-name collisions.
        copy.data.name='film_'+n
        copy.name='preset_'+n
    grass_lod(source,coll,mats['grass'],rng)
    for n,step in (('Shrubs and ivy',4),('Weeds',14),('Foreground leaves',3)):
        leaf_lod(source,n,coll,mats['grass'],rng,step)
    for n in ('Yellow flowers','White flowers'):
        flower_lod(source,n,coll,mats['grass'],rng)
    plants={'Grass','Weeds','Foreground leaves','Shrubs and ivy','Cloud shadows','Rain streaks','Suspended moisture'}
    shared={}
    parent=obj(coll,'Linked hero plants',None)
    sky_material = bpy.data.materials['Painted sky'].copy()
    sky_material.name = 'Painted sky still'
    sky_image = next(n for n in sky_material.node_tree.nodes if n.type == 'TEX_IMAGE')
    for link in list(sky_image.inputs['Vector'].links):
        sky_material.node_tree.links.remove(link)
    for o in native:
        if o.type not in {'MESH','CURVE'} or o.name in plants or o.name.startswith(('Sun shaft','Yellow flowers','White flowers')):
            continue
        if o.name in ('Painted sky','Southern sky'):
            mesh=o.data.copy()
            mesh.materials[0] = sky_material
        elif o.data in shared:
            mesh=shared[o.data]
        else:
            if o.type=='CURVE':
                mesh=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
            else:
                mesh=o.data.copy()
            mat=o.active_material
            if mat and mat.name in ('Rusted iron','Weathered concrete'):
                kind='ground' if o.name=='Roof slab' else ('iron' if mat.name=='Rusted iron' else 'wall')
                # Added scupper already has its own iron UVs and vertex pigment.
                uv_mesh(mesh,kind)
                mesh.materials.clear()
                mesh.materials.append(mats[kind])
            shared[o.data]=mesh
        copy=obj(coll,'web '+o.name,mesh,parent=parent if o.name.startswith(('Buttercup','Lady fern')) else None)
        copy.matrix_world=o.matrix_world.copy()
    return scene,mats


def export(directory):
    source=bpy.context.scene
    sun,rain=bake_canopy(directory)
    scene,mats=runtime_scene(source)
    (HERE/'3d').mkdir(exist_ok=True)
    for size,suffix in ((1024,''),(4096,'-ultra')):
        color,normal=bake_atlas(directory,size,(sun,rain))
        for mat in mats.values():
            mat.node_tree.nodes['Colour atlas'].image=color
            mat.node_tree.nodes['Normal atlas'].image=normal
        for o in scene.objects:
            o.select_set(size==4096 or not o.get('ultra_detail'))
        path=HERE/'3d'/(NAME+suffix+'.glb')
        bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,
                                  use_active_scene=True,export_cameras=True,export_gpu_instances=True,
                                  export_vertex_color='ACTIVE',export_image_format='AUTO',export_animations=False)
        print(f'{path.name}: {path.stat().st_size/1024**2:.2f} MiB',flush=True)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--base',type=Path)
    parser.add_argument('--stills',type=Path)
    parser.add_argument('--proof',type=Path)
    parser.add_argument('--native-only',action='store_true')
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    bpy.ops.wm.open_mainfile(filepath=str((args.base or SOURCE).resolve()),use_scripts=False)
    bpy.context.preferences.filepaths.save_version=0
    with TemporaryDirectory(prefix='meadow-bake-') as folder:
        directory=Path(folder)
        if args.base:
            prepare_native(directory)
        if bpy.context.scene.get('rooftop_revision')!=2:
            raise ValueError('Expected the prepared native meadow; use --base for the original Blender scene')
        native_updated = add_native_motion()
        if args.proof:
            gpu()
            still('lowWide',args.proof,960,10)
            return
        if args.base or native_updated:
            bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE),compress=True)
        if args.stills:
            gpu()
            args.stills.mkdir(parents=True,exist_ok=True)
            for cam,rain in [('lowWide',0),('highWide',1),('flowers',0)]:
                still(cam,args.stills/(cam+'.png'),1920,32,rain)
        if not args.native_only:
            export(directory)


if __name__=='__main__':
    main()
