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
import bmesh
import numpy as np
import OpenImageIO as oiio
from mathutils import Vector, noise as fbm
from bisect import bisect_left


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


def bake_atlas(directory, size, canopy, paving_height, paving_roughness):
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
    paving=paving_height.reshape(n,step,n,step).mean(axis=(1,3))
    dy,dx=np.gradient(paving,CANOPY_SIZE/n)
    strength=1.45
    length=np.sqrt(1.+strength**2*(dx*dx+dy*dy))
    normal[n:,:n]=127.5+127.5*np.stack((-strength*dx,strength*dy,np.ones_like(dx)),axis=2)/length[:,:,None]
    # Water marks are larger than the normal detail. Keep the roughness atlas
    # at 1024 in both tiers, with the same bottom-left UV quadrant.
    mask_size=512
    mask_step=paving_roughness.shape[0]//mask_size
    gloss=np.full((mask_size*2,mask_size*2,3),69,np.uint8)
    marks=paving_roughness.reshape(mask_size,mask_step,mask_size,mask_step).mean(axis=(1,3))
    gloss[mask_size:,:mask_size]=255.*marks[:,:,None]
    return (packed_jpeg(directory, f"Rooftop pigments {size}", color),
            packed_jpeg(directory, f"Rooftop relief {size}", normal, True),
            packed_jpeg(directory, "Wet paving roughness 1024", gloss, True))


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
TORII_CENTER = (1.15, 6.55, 0.)
TORII_ANGLE = -.12
TORII_CAMERA = ((-.79,3.84,1.05),(1.18,6.76,1.31))
TORII_PUDDLE = (.51,1.65,.45,.40)
SHRINE_OFFSET = (-.06,-.28,.31)
# Endpoints and width in metres. The distant ends project onto different
# patches of the painted opening. Emitters, light pools and web rays share them.
SHAFTS = [
    ((1.48,6.09,-.29),(6.34,53,24.8),2.72,2.72,.131),
    ((2.39,6.30,-.25),(5.71,51,24.1),.77,.77,.093),
    ((.64,6.19,-.20),(5.35,52,24.6),.62,.62,.073),
]
STORM_EYE = (.3,.2,.62)
STORM_OPENING = (m.radians(1),m.radians(27))
STORM_RADIUS = (.171,.085)
PUDDLES = [(1.52,3.00,.69,.46), (.72,2.33,.30,.17)]
FLOWER_CAM = ((2.94,5.77,1.34),(3.64,7.08,1.11))
CANOPY_MIN = (-5,-3)
CANOPY_SIZE = 13
PAVING_ROWS = (.65,1.92,3.24,4.55,5.83,7.2)
SEAM = (.006,.007,.0025)  # groove half-width, depth and arris bevel (m)


def vertices(mesh):
    a = np.empty(len(mesh.vertices)*3,np.float32)
    mesh.vertices.foreach_get('co',a)
    return a.reshape(-1,3)


def deck_outline(slab):
    """The terrace boundary, kept from before the joints were cut into the deck."""
    if 'deck_outline' in slab:
        return np.asarray(slab['deck_outline'],np.float32).reshape(-1,2)
    return vertices(slab.data)[:,:2]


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


def time_value(tree, label, expression):
    value = tree.nodes.new('ShaderNodeValue')
    value.label = label
    value.outputs[0].driver_add('default_value').driver.expression = expression
    return value.outputs[0]


def native_cloud_motion(scene):
    tree = bpy.data.materials['Painted sky'].node_tree
    texture = next(n for n in tree.nodes if n.type == 'TEX_IMAGE')
    for node in list(tree.nodes):
        if node.type not in {'OUTPUT_MATERIAL','EMISSION','TEX_IMAGE'}:
            tree.nodes.remove(node)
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

    outer = smoothstep(radius, 1.02, 1.95)
    ring = math('SUBTRACT', 1., outer)
    fps = scene.render.fps / scene.render.fps_base
    seconds = f'((frame-1)/{fps})'
    angle = math('MULTIPLY', ring, time_value(tree,'Ring swirl',f'-.24*sin({seconds}*.28)'))
    breath = math('SUBTRACT', 1., math('MULTIPLY',ring,time_value(tree,'Ring breath',f'.047*sin({seconds}*.62)')))
    sine, cosine = math('SINE',angle), math('COSINE',angle)
    twisted = (
        math('SUBTRACT',math('MULTIPLY',x,cosine),math('MULTIPLY',y,sine)),
        math('ADD',math('MULTIPLY',x,sine),math('MULTIPLY',y,cosine)),
    )
    offset = []
    for coordinate, axis, rotated, scale, amp, speed, drift_amp, drift_speed in (
        (u,x,twisted[0],.107,-.029,.17,-.0036,.39),
        (v,y,twisted[1],.092,-.009,.21,.0023,.30),
    ):
        movement = time_value(tree,'Cloud bank drift',f'{amp}*sin({seconds}*{speed})')
        drift = time_value(tree,'Opening drift',f'{drift_amp}*sin({seconds}*{drift_speed})')
        edge = smoothstep(math('MINIMUM', coordinate, math('SUBTRACT', 1., coordinate)), 0., .07)
        deform = math('MULTIPLY', scale, math('SUBTRACT',math('MULTIPLY',rotated,breath),axis))
        drift = math('MULTIPLY',ring,drift)
        advection = math('MULTIPLY',movement,math('MULTIPLY',outer,edge))
        offset.append(math('ADD',coordinate,math('ADD',deform,math('ADD',drift,advection))))
    tree.links.new(vector(*offset), texture.inputs['Vector'])


def storm_density(azimuth, elevation, lattice):
    """Overlapping billows at three scales, compressed into banks near the horizon."""
    u=azimuth*11
    v=elevation*21 + .8*np.tanh(elevation*3)
    warp=sample(lattice,u*.31+12,v*.43+28,True)-.5
    v=v+.64*warp+.24*np.sin(u*.37)
    u=u+sample(lattice,u*.42-15,v*.37+16,True)*1.24
    result=0.
    for octave,weight in enumerate((.57,.25,.12,.06)):
        frequency=1.92**octave
        result+=weight*sample(lattice,u*frequency+21*octave,v*frequency+17*octave,True)
    return result


def bake_storm_texture(directory, lattice):
    # Reproject the existing procedural painting to pick up fine cumulus detail.
    # Blue in that painting gives way to opaque charcoal clouds in this atlas.
    sky=bpy.data.materials['Painted sky']
    paint=image_bytes(next(n.image for n in sky.node_tree.nodes if n.type=='TEX_IMAGE'),directory)
    azimuth=(np.arange(1536,dtype=np.float32)[None,:]/1535-.5)*TAU
    elevation=(.5-np.arange(768,dtype=np.float32)[:,None]/767)*m.pi
    density=storm_density(azimuth,elevation,lattice)
    front=storm_density(azimuth+.020,elevation+.036,lattice)
    sculpt=np.clip(.53+(density-front)*2.65,0,1)
    x=np.clip(np.round((.5+azimuth/m.radians(160))*(paint.shape[1]-1)),0,paint.shape[1]-1).astype(int)
    y=np.clip(np.round((540-300*np.tan(np.clip(elevation,-.32,1.06)))/630*(paint.shape[0]-1)),
              0,paint.shape[0]-1).astype(int)
    pigment=paint[y,x].astype(np.float32)/255
    old_blue=smooth((pigment[:,:,2]-pigment[:,:,0]-.065)*4.4)
    cloud_detail=pigment.mean(axis=2)
    paint_weight=(1-old_blue*.82)*smooth((m.radians(80)-abs(azimuth))/.42)*.44
    luma=np.clip((.30*sculpt+.70*smooth((density-.19)*1.58))*(1-paint_weight)
                 + paint_weight*cloud_detail,0,1)
    high=smooth((elevation-.40)/.37)
    ledges=np.zeros_like(luma)
    for height,phase,weight in ((.09,1.,.56),(.225,2.4,.41),(.355,.3,.27)):
        crest=height+.032*np.sin(azimuth*8+phase)+.012*np.sin(azimuth*17-phase)
        ledges+=weight*np.exp(-((elevation-crest)/.040)**2)
    luma=np.clip(luma*(1-.40*high)+ledges*(.23+.57*sculpt),0,1)
    fog=np.exp(-np.maximum(elevation,0)*6.4)
    a,e=STORM_OPENING
    distance=np.hypot((azimuth-a)*m.cos(e)/STORM_RADIUS[0],(elevation-e)/STORM_RADIUS[1])
    silver=np.exp(-((distance-1.18)/.43)**2) * (.47+.53*sculpt)
    rgb=np.array([33.,51.,64.]) + luma[:,:,None]*np.array([113.,127.,134.])
    rgb-=high[:,:,None]*np.array([20.,23.,24.])
    rgb=rgb*(1-.39*fog[:,:,None])+np.array([83.,109.,125.])*(.39*fog[:,:,None])
    rgb+=silver[:,:,None]*np.array([76.,77.,67.])
    grit=sample(lattice,azimuth*121+11,elevation*131-9,True)-.5
    rgb+=grit[:,:,None]*8.
    # Sampleable from either side of the equirectangular seam.
    rgb[:,-1]=rgb[:,0]
    return packed_jpeg(directory,'Storm clouds - slate and silver atlas',rgb)


def aperture_sky(directory):
    """The remaining blue is a small patch of clear sky above the cloud meshes."""
    height,width=256,512
    u=np.linspace(-1,1,width,dtype=np.float32)[None,:]
    v=np.linspace(1,0,height,dtype=np.float32)[:,None]
    light=np.exp(-((u-.074)/.125)**2-((v-.354)/.057)**2)
    rgb=np.array([63.,127.,181.])+light[:,:,None]*np.array([61.,42.,18.])
    return packed_jpeg(directory,'Blue above the storm',rgb)


def storm_cloud_shell(coll, name, material, lattice, inner, outer, rows):
    """A displaced annular shell seen from below. Shared rings form the only opening."""
    azimuth,elevation=STORM_OPENING
    forward=np.array([m.sin(azimuth)*m.cos(elevation),m.cos(azimuth)*m.cos(elevation),m.sin(elevation)])
    across=np.array([m.cos(azimuth),-m.sin(azimuth),0.])
    upward=np.cross(across,forward)
    around=112
    theta=np.arange(around)*TAU/around
    c,s=np.cos(theta),np.sin(theta)
    edge=1/np.hypot(c/STORM_RADIUS[0],s/STORM_RADIUS[1])
    edge+=.010*np.sin(7*theta+.6)+.006*np.cos(13*theta-1)+.004*np.sin(19*theta)
    blend=np.linspace(inner,outer,rows)[:,None]
    angle=edge+(m.pi-.001-edge)*blend
    tangent=c[:,None]*across+s[:,None]*upward
    direction=np.cos(angle)[:,:,None]*forward+np.sin(angle)[:,:,None]*tangent
    lon=np.arctan2(direction[:,:,0],direction[:,:,1])
    lat=np.arcsin(direction[:,:,2])
    density=storm_density(lon,lat,lattice)
    radius=118-48*density-12*np.exp(-blend*46)*(.5+.5*np.cos(6*theta))
    positions=(direction*radius[:,:,None]).reshape(-1,3)
    uv=np.column_stack(((lon/TAU+.5).ravel(),(lat/m.pi+.5).ravel()))
    faces=[]
    for r in range(rows-1):
        for i in range(around):
            j=(i+1)%around
            faces.append((r*around+i,(r+1)*around+i,(r+1)*around+j,r*around+j))
    if outer==1:
        faces.append(tuple((rows-1)*around+i for i in range(around)))
    data=bpy.data.meshes.new(name)
    data.from_pydata(positions.tolist(),[],faces)
    layer=data.uv_layers.new(name='Storm panorama')
    for poly in data.polygons:
        coords=uv[list(poly.vertices)].copy()
        if np.ptp(coords[:,0])>.5:
            coords[coords[:,0]<.5,0]+=1.
        for index,coord in zip(poly.loop_indices,coords):
            layer.data[index].uv=coord
    data.materials.append(material)
    cloud=obj(coll,name,data,STORM_EYE)
    if inner==0:
        rgba=np.ones((rows,around,4),np.float32)
        rgba[:,:,3]=smooth(blend/.024)
        alpha=data.color_attributes.new(name='Cloud rim opacity',type='BYTE_COLOR',domain='POINT')
        alpha.data.foreach_set('color',rgba.ravel())
        cloud.shape_key_add(name='Basis')
        taper=np.exp(-(blend*22)**2)
        wider=angle+edge*.10*taper
        roll=theta+.25*taper
        tilted=np.cos(roll)[:,:,None]*across+np.sin(roll)[:,:,None]*upward
        morphs=(
            ('Opening breath',np.cos(wider)[:,:,None]*forward+np.sin(wider)[:,:,None]*tangent,.62),
            ('Cloud rim swirl',np.cos(angle)[:,:,None]*forward+np.sin(angle)[:,:,None]*tilted,.28),
        )
        fps=bpy.context.scene.render.fps/bpy.context.scene.render.fps_base
        for key,target,speed in morphs:
            shape=cloud.shape_key_add(name=key)
            shape.data.foreach_set('co',np.float32(target*radius[:,:,None]).ravel())
            shape.slider_min=-1.
            shape.driver_add('value').driver.expression=f'sin((frame-1)*{speed/fps})'
    for ray in ('shadow','diffuse','transmission','volume_scatter'):
        setattr(cloud,'visible_'+ray,False)
    drift_cloud(cloud)


def drift_cloud(cloud):
    fps=bpy.context.scene.render.fps/bpy.context.scene.render.fps_base
    cloud.driver_add('rotation_euler',2).driver.expression=f'-.01005*sin((frame-1)*{.39/fps})'
    cloud.driver_add('rotation_euler',0).driver.expression=f'-.0048*sin((frame-1)*{.30/fps})'


def storm_shelves(coll):
    """Nearer 3D cloud banks, with translucent rims over the continuous deck."""
    center=V(STORM_EYE)
    points,faces,rgba=[],[],[]
    sides,rows=48,7
    for i,(az,el,width,height,depth) in enumerate((
        (-.50,.17,.36,.051,66),(.55,.15,.42,.050,67),
        (-.41,.31,.28,.059,71),(.50,.34,.28,.073,74),
        (-.58,.46,.24,.066,75),(.63,.46,.26,.068,79),
    )):
        first=len(points)
        for row in range(rows):
            r=max(.002,row/(rows-1))
            for j in range(sides):
                t=j*TAU/sides
                shoulder=1+.16*m.sin(t*5+i)+.09*m.cos(t*11-i)
                yaw=az+width*r*shoulder*m.cos(t)
                pitch=el+height*r*shoulder*m.sin(t)+.022*m.sin((yaw-az)*7+i)
                distance=depth-6*(1-r*r)+1.8*m.sin(t*7+i)*r
                p=(distance*m.sin(yaw)*m.cos(pitch),distance*m.cos(yaw)*m.cos(pitch),distance*m.sin(pitch))
                points.append(p)
                v=r*m.sin(t)
                fringe=float(smooth((v+.39)*1.27))
                shade=.81+.19*m.sin(yaw*34+.3*i)+.07*m.cos(yaw*69+i)
                rgb=(.102+.25*fringe,.170+.25*fringe,.205+.25*fringe)
                opacity=.67*float(smooth((1-r)*3.5))*(.55+.45*float(smooth((v+.64)*1.34)))
                rgba.append([channel*shade for channel in rgb]+[opacity])
        for row in range(rows-1):
            for j in range(sides):
                k=(j+1)%sides
                a=first+row*sides
                faces.append((a+j,a+sides+j,a+sides+k,a+k))
    mat=bpy.data.materials.new('Storm shelf mist')
    mat.use_nodes=True
    tree=mat.node_tree
    codes=tree.nodes.new('ShaderNodeVertexColor')
    codes.layer_name='Shelf pigment'
    emission=tree.nodes.new('ShaderNodeEmission')
    tree.links.new(codes.outputs['Color'],emission.inputs['Color'])
    drive(emission.inputs['Strength'],'default_value',1.,.65)
    blend=tree.nodes.new('ShaderNodeMixShader')
    tree.links.new(codes.outputs['Alpha'],blend.inputs[0])
    tree.links.new(tree.nodes.new('ShaderNodeBsdfTransparent').outputs[0],blend.inputs[1])
    tree.links.new(emission.outputs[0],blend.inputs[2])
    tree.links.new(blend.outputs[0],tree.nodes['Material Output'].inputs[0])
    data=bpy.data.meshes.new('Scalloped rain banks')
    data.from_pydata(points,[],faces)
    color=data.color_attributes.new(name='Shelf pigment',type='BYTE_COLOR',domain='POINT')
    color.data.foreach_set('color',np.asarray(rgba,np.float32).ravel())
    data.materials.append(mat)
    cloud=obj(coll,'Storm shelf banks',data,center)
    for ray in ('shadow','diffuse','transmission','volume_scatter'):
        setattr(cloud,'visible_'+ray,False)
    drift_cloud(cloud)


def prepare_storm(scene, directory):
    if scene.get('storm_cloud_meshes'):
        return False
    lattice=np.random.default_rng(851).random((192,192),dtype=np.float32)
    mat=bpy.data.materials.new('Storm cloud cover')
    mat.use_nodes=True
    tree=mat.node_tree
    tree.nodes.remove(tree.nodes.get('Principled BSDF'))
    tex=tree.nodes.new('ShaderNodeTexImage')
    tex.image=bake_storm_texture(directory,lattice)
    emission=tree.nodes.new('ShaderNodeEmission')
    tree.links.new(tex.outputs[0],emission.inputs['Color'])
    tree.links.new(emission.outputs[0],tree.nodes['Material Output'].inputs[0])
    drive(emission.inputs['Strength'],'default_value',.94,.66)
    rim=mat.copy()
    rim.name='Storm aperture feather'
    nodes=rim.node_tree.nodes
    links=rim.node_tree.links
    ramp=nodes.new('ShaderNodeVertexColor')
    ramp.layer_name='Cloud rim opacity'
    mix=nodes.new('ShaderNodeMixShader')
    links.new(ramp.outputs['Alpha'],mix.inputs[0])
    links.new(nodes.new('ShaderNodeBsdfTransparent').outputs[0],mix.inputs[1])
    links.new(next(n for n in nodes if n.type=='EMISSION').outputs[0],mix.inputs[2])
    links.new(mix.outputs[0],nodes['Material Output'].inputs[0])
    coll=collection('Storm cloud meshes')
    storm_cloud_shell(coll,'Storm aperture billows',rim,lattice,0.,.155,19)
    storm_cloud_shell(coll,'Storm canopy',mat,lattice,.155,1.,45)
    storm_shelves(coll)
    backdrop=next(n for n in bpy.data.materials['Painted sky'].node_tree.nodes if n.type=='TEX_IMAGE')
    backdrop.image=aperture_sky(directory)
    lamps=(
        ('Sunlit meadow',25300.),('West edge of opening',3370.),('Flower bank rim',4300.),
        ('Warm return off the wet roof',82.),('Sun pool at the torii',4450.),
    )
    for name,power in lamps:
        drive(scene.objects[name].data,'energy',power,0.)
    background=scene.world.node_tree.nodes['Background']
    drive(background.inputs['Strength'],'default_value',.36,.47)
    shaft_collection=scene.objects['Sun pool at the torii'].users_collection[0]
    for old in list(scene.objects):
        if old.name.startswith('Shaft aperture ') and old.type=='EMPTY':
            bpy.data.objects.remove(old,do_unlink=True)
    animate_shafts(scene,shaft_collection)
    rain=bpy.data.materials['Falling rain'].node_tree
    mix=next(n for n in rain.nodes if n.type=='MIX_SHADER')
    drive(mix.inputs[0],'default_value',.048,.24)
    scene['storm_cloud_meshes']=True
    scene.frame_set(1)
    return True


def animate_shafts(scene, coll):
    for o in list(scene.objects):
        if o.name.startswith(('Sun shaft ','Shaft aperture ')):
            bpy.data.objects.remove(o,do_unlink=True)
    fps=scene.render.fps/scene.render.fps_base
    time=f'((frame-1)/{fps})'
    for i,(foot,top,near,far,gain) in enumerate(SHAFTS):
        ray_volume(i,foot,top,near,far,gain,coll)
        beam=bpy.data.objects[f'Sun shaft {i}']
        target=obj(coll,f'Shaft aperture {i}',None,top)
        # Convert the cylindrical painting's UV displacement to scene metres.
        shift=(f'{top[1]*m.radians(160)*.0036}*sin({time}*.39)',
               '0',f'{-top[1]*630/300*.0023}*sin({time}*.30)')
        for axis in (0,2):
            target.driver_add('location',axis).driver.expression=f'{top[axis]}+({shift[axis]})'
            center=(foot[axis]+top[axis])*.5
            beam.driver_add('location',axis).driver.expression=f'{center}+.5*({shift[axis]})'
        track=beam.constraints.new('DAMPED_TRACK')
        track.track_axis='TRACK_Z'
        track.target=target
        tree=beam.active_material.node_tree
        volume=next(n for n in tree.nodes if n.type=='PRINCIPLED_VOLUME')
        source=volume.inputs['Emission Strength'].links[0].from_socket
        shimmer=time_value(tree,'Shaft shimmer',f'.91+.09*cos({time}*.95+{i}*1.2)+.045*sin({time}*2.1+{i}*.8)')
        math,_=motion_fields(tree)
        tree.links.new(math('MULTIPLY',source,shimmer),volume.inputs['Emission Strength'])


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


def weathered_craft(name, roughness, scale, coat=0.):
    mat = material(name,roughness,atlas=False)
    tree = mat.node_tree
    surface = tree.nodes.get('Principled BSDF')
    surface.inputs['Coat Weight'].default_value = coat
    drive(surface.inputs['Coat Roughness'],'default_value',.24,.09)
    pigment_node = next(n for n in tree.nodes if n.type == 'VERTEX_COLOR')
    grain = tree.nodes.new('ShaderNodeTexNoise')
    grain.inputs['Scale'].default_value = scale
    grain.inputs['Detail'].default_value = 4.
    coordinates = tree.nodes.new('ShaderNodeTexCoord').outputs['Object']
    tree.links.new(coordinates,grain.inputs[0])
    mottling = tree.nodes.new('ShaderNodeMapRange')
    mottling.inputs['To Min'].default_value = .48
    mottling.inputs['To Max'].default_value = 1.12
    tree.links.new(grain.outputs['Fac'],mottling.inputs['Value'])
    mult = tree.nodes.new('ShaderNodeMixRGB')
    mult.blend_type = 'MULTIPLY'
    mult.inputs[0].default_value = 1.
    tree.links.new(pigment_node.outputs[0],mult.inputs[1])
    tree.links.new(mottling.outputs[0],mult.inputs[2])
    tree.links.new(mult.outputs[0],surface.inputs['Base Color'])
    bump = tree.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = .32
    bump.inputs['Distance'].default_value = .012
    tree.links.new(grain.outputs['Fac'],bump.inputs['Height'])
    tree.links.new(bump.outputs[0],surface.inputs['Normal'])
    return mat


def vermilion_finish(directory):
    """Bake rain streaks and broken paint on the two posts, swept beam and joinery."""
    size=1024
    n=size//2
    y,x=np.mgrid[:n,:n].astype(np.float32)/n
    noise=np.random.default_rng(151).random((128,128),dtype=np.float32)
    color=np.empty((size,size,3),np.uint8)
    normal=np.empty_like(color)
    for tile in range(4):
        posts=tile<2
        def field(u,v,seed):
            return sample(noise,u+tile*19+seed,v+tile*11,True)
        grain=field(x*(64 if posts else 8),y*(5 if posts else 64),11)
        weather=field(x*13,y*11,27)
        spores=field(x*87,y*92,43)
        run=field(x*29,y*3.1,5)*.62+field(x*52,y*8,12)*.38
        heel=smooth((y-.74)*5.8) if posts else smooth((np.abs(x-.5)-.27)*5.)
        exposed=smooth((.55*weather+.27*grain+.18*spores+.23*heel-.58)*11)
        sludge=smooth((.61-run)*3.8)*(.24+.47*heel)
        stain=run*(.75 if posts else .57)+weather*.25
        vermilion=np.array([153,82,62]) + (stain-.43)[:,:,None]*np.array([83,48,33])
        cedar=np.array([109,110,99]) + (grain-.46)[:,:,None]*np.array([62,60,50])
        pigment=vermilion*(1-exposed[:,:,None])+cedar*exposed[:,:,None]
        pigment*=1-.40*sludge[:,:,None]
        dirt=smooth((.60*weather+.40*spores+.40*heel-.70)*9)
        pigment=pigment*(1-.74*dirt[:,:,None])+np.array([58,65,36])*(.74*dirt[:,:,None])
        row,col=(1-tile//2)*n,(tile%2)*n
        color[row:row+n,col:col+n]=np.clip(pigment,0,255)
        dy,dx=np.gradient(grain*.34+spores*.09-exposed*.44)
        normal[row:row+n,col:col+n]=127.5+127.5*np.stack(
            (-1.9*dx,1.9*dy,np.ones_like(dx)),axis=2)/np.sqrt(1+3.61*(dx*dx+dy*dy))[:,:,None]
    mat=material('Torii vermilion',.86)
    nodes=mat.node_tree.nodes
    nodes['Colour atlas'].image=packed_jpeg(directory,'Faded vermilion and exposed cedar',color)
    nodes['Normal atlas'].image=packed_jpeg(directory,'Flaking paint relief',normal,True)
    surface=nodes.get('Principled BSDF')
    surface.inputs['Specular IOR Level'].default_value=.18
    surface.inputs['Coat Weight'].default_value=.026
    drive(surface.inputs['Coat Roughness'],'default_value',.58,.39)
    return mat


def stone_block(mesh, center, width, depth, height, color, rng):
    """Irregular split edges along both shoulders of each hand-set paver."""
    x,y,z = center
    outline = [(-.39,-.5),(.35,-.5),(.5,-.31),(.5,.34),(.36,.5),(-.32,.5),(-.5,.32),(-.5,-.34)]
    outline = [(a+rng.uniform(-.055,.055),b+rng.uniform(-.055,.055)) for a,b in outline]
    rings = [[(x+a*width*s,y+b*depth*s,z+h*height) for a,b in outline]
             for s,h in ((.93,-.5),(1.,.24),(.88,.5))]
    for ring in range(2):
        for i in range(8):
            j=(i+1)%8
            c=shade(color,rng.uniform(.65,.90) if ring==0 else rng.uniform(.88,1.13))
            mesh.face((rings[ring][i],rings[ring][j],rings[ring+1][j],rings[ring+1][i]),c)
    for i in range(1,7):
        mesh.face((rings[-1][0],rings[-1][i],rings[-1][i+1]),color)


def torii_wood(mesh):
    """Two plain cedar posts leaning in about 5 degrees from the old stone shoes, a long
    kasagi overhanging about 45% of the post spacing with thicker, lifted ends, and a nuki
    27% below the top that passes through the posts."""
    base,top,lean=.76,1.86,.0873   # footing half-span, kasagi height, inward run per metre
    bands=((.13,.072),(.36,.070),(1.02,.066),(1.86,.061))
    sides=14
    for side in (-1,1):
        mesh.tile=int(side==1)
        rings=[[(side*(base-lean*(height-.13))+r*m.cos(i*TAU/sides),r*m.sin(i*TAU/sides),height)
                for i in range(sides)] for height,r in bands]
        for row in range(len(rings)-1):
            lo,hi=((bands[k][0]-.13)/1.73 for k in (row,row+1))
            for i in range(sides):
                k=(i+1)%sides
                u,v=i/sides,(i+1)/sides
                mesh.face((rings[row][i],rings[row][k],rings[row+1][k],rings[row+1][i]),
                          (255,229,193),uv=[(u,lo),(v,lo),(v,hi),(u,hi)])
    mesh.tile=2
    span=base-lean*(top-.13)
    reach=span+.9*span
    mesh.tube([(-reach,0,top+.045),(-span,0,top+.008),(0,0,top),(span,0,top+.008),(reach,0,top+.045)],
              [.074,.064,.061,.064,.074],(255,227,188),14)
    # Shimaki: a darker band right under the kasagi, its tips swept up a little less.
    band=reach*.94
    mesh.tube([(-band,0,top-.108+.032),(-span,0,top-.103),(0,0,top-.102),(span,0,top-.103),(band,0,top-.108+.032)],
              [.050,.047,.046,.047,.050],(168,118,96),14)
    tie=1.40
    stub=base-lean*(tie-.13)+.175   # the nuki runs through and out about 17 cm
    mesh.tube([(-stub,0,tie),(stub,0,tie)],[.042,.041],(248,222,187),12)
    # Nemaki: dark collars where the posts meet the stone shoes.
    for side in (-1,1):
        mesh.tile=int(side==1)
        foot=side*base
        mesh.tube([(foot,0,.115),(foot+side*lean*-.19,0,.305)],[.084,.081],(92,70,60),14)


def classic_torii(scene):
    """Rebuild the gate in place with the classic leaning silhouette."""
    if scene.get('classic_torii')==2:
        return False
    gate=scene.objects['Plain cedar torii']
    old=gate.data
    wood=Mesh()
    torii_wood(wood)
    gate.data=wood.data('Plain cedar torii',gate.active_material)
    bpy.data.meshes.remove(old)
    scene['classic_torii']=2
    return True


def simplify_torii(scene):
    gate=scene.objects.get('Torii swept lintel and posts')
    if gate is None:
        return False
    coll=gate.users_collection[0]
    simple=Mesh()
    torii_wood(simple)
    gate.data=simple.data('Four cedar poles',gate.active_material)
    gate.name='Plain cedar torii'
    bpy.data.objects.remove(scene.objects['Torii copper rain cap'],do_unlink=True)
    old_moss=scene.objects['Torii moss at drip edges and footings']
    bpy.data.objects.remove(old_moss,do_unlink=True)
    gate_moss(coll,random.Random(1743))
    return True


def approach_stones(rng):
    granite = Mesh(1)
    for x in (-.79,.79):
        stone_block(granite,(x,0,.065),.46,.46,.13,tint('5e675c'),rng)
        stone_block(granite,(x,0,.132),.36,.34,.07,tint('697260'),rng)
    sx,sy,sz=SHRINE_OFFSET
    for y,z,w,d,h in ((.99,.061,1.07,.90,.13),(1.12,.195,.87,.68,.16),
                       (1.14,.35,.72,.55,.19),(1.14,.475,.73,.58,.09),
                       (1.14,.537,.66,.53,.046)):
        stone_block(granite,(sx,y+sy,z),w,d,h,tint(rng.choice(('6e7166','686e5e','74725d'))),rng)
    for y in (-3.53,-2.86,-2.19,-1.56,-.94,-.32,.40):
        x=.08*m.sin(y*1.8)-.12
        color=tint(rng.choice(('575b53','64655c','6c6d64','575a51')))
        if y==-2.19:
            stone_block(granite,(x-.08,y+.016,-.008),.22,.31,.041,color,rng)
            stone_block(granite,(x+.131,y-.013,-.015),.17,.26,.036,shade(color,.82),rng)
        else:
            stone_block(granite,(x,y,.003),rng.uniform(.38,.50),rng.uniform(.25,.34),rng.uniform(.034,.049),color,rng)
    return granite


def shrine_and_approach(coll, stone, wood, dark, rng):
    granite=approach_stones(rng)
    sx,sy,sz=SHRINE_OFFSET
    gabled = Mesh(1)
    gabled.box((0,1.14,.49),(.51,.43,.49),tint('805437'))
    gabled.box((0,.911,.48),(.36,.035,.35),tint('573829'))
    for i in range(7):
        gabled.box((-.147+i*.049,.889,.48),(.014,.015,.29),tint('996f46'))
    gabled.box((0,.88,.627),(.39,.034,.035),tint('ac7848'))
    gabled.box((0,.88,.328),(.39,.034,.036),tint('a8784f'))
    roof=Mesh(1)
    for side in (-1,1):
        for i in range(8):
            a=.817+i*.081
            roof.face(((0,a,.93),(side*.385,a,.697),(side*.385,a+.084,.697),(0,a+.084,.93)),
                      tint(rng.choice(('333d39','414743','373b34'))))
            roof.tube([(0,a,.933),(side*.387,a,.700)],[.010,.010],tint('556057'),5)
    roof.tube([(0,.786,.932),(0,1.481,.932)],[.034,.034],tint('424b43'),8)
    for part in (gabled,roof):
        part.vertices=[(x+sx,y+sy,z+sz) for x,y,z in part.vertices]
    for name,mesh,mat in (('Torii footings and approach',granite,stone),
                          ('Shrine cedar casing',gabled,wood),('Shrine tiled canopy',roof,dark)):
        obj(coll,name,mesh.data(name,mat),TORII_CENTER,TORII_ANGLE)


def gate_greenery(coll, rng):
    mat=bpy.data.materials['Flower bank']
    g=Mesh(2)
    for rail in (0,1):
        for i in range(36 if rail==0 else 20):
            z=.11+i*.038
            u=(-.80 if rail==0 else .79)+m.sin(i*.36)*.13
            p=V((u,-.174+.029*m.sin(i*.63),z))
            angle=rng.uniform(0,TAU)
            vector=(.115*m.cos(angle),.075*m.sin(angle),rng.uniform(.036,.093))
            blade(g,p,vector,rng.uniform(.028,.053),tint(rng.choice(('446841','5d7841','628247','3b5634'))),.028,True)
            if i:
                g.tube([previous,p],[.007,.006],tint('536344'),5)
            previous=p
    for _ in range(65):
        x=rng.choice((-.80,.80))+rng.uniform(-.22,.22)
        y=rng.uniform(-.25,.18)
        blade(g,(x,y,.076),(rng.uniform(-.10,.10),rng.uniform(-.11,.12),.04),.015,tint('748048'),.018)
    for i in range(20):
        x=rng.choice((-.55,.51))+rng.uniform(-.13,.13)
        y=rng.uniform(-1.88,-.30)
        z=rng.uniform(.20,.39)
        stem=(x+.045,y+.017,z)
        g.tube([(x,y,.018),(x+.013,y,.14),stem],[.003,.003,.002],tint('74834e'),4)
        first=len(g.colors)
        blossom(g,stem,rng.uniform(.021,.039),(.23,-.30,.83),5+i%2)
        if i%3==0:
            for k in range(first,len(g.colors)):
                rgb=g.colors[k]
                if rgb[0]>210:
                    g.colors[k]=tint('e7d5bd' if i%2 else 'bba4cf')
    obj(coll,'Gate ivy and path flowers',g.data('Gate ivy and path flowers',mat),TORII_CENTER,TORII_ANGLE)


def gate_moss(coll, rng):
    mesh=Mesh(2)
    colors=tuple(map(tint,('414931','58633d','7c8054','717840','4f5a37')))

    def patch(center, width, depth, height_at):
        x,y=center
        rim=[]
        for i in range(8):
            angle=i*TAU/8
            a=x+width*m.cos(angle)*rng.uniform(.62,1.)
            b=y+depth*m.sin(angle)*rng.uniform(.64,1.)
            rim.append((a,b,height_at(a,b)+.004))
        heart=(x,y,height_at(x,y)+rng.uniform(.008,.019))
        color=rng.choice(colors)
        for i in range(8):
            mesh.face((heart,rim[i],rim[(i+1)%8]),color,colors=[color,shade(color,.73),shade(color,.84)])

    # Moss is limited to the sheltered stone shoes.
    for site in (-.79,.79):
        for _ in range(45):
            x=site+rng.uniform(-.167,.159)
            y=rng.uniform(-.156,-.114)
            patch((x,y),.024,.019,lambda _x,_y:.166)
    material=bpy.data.materials.get('Torii moss') or weathered_craft('Torii moss',.94,41.)
    obj(coll,'Torii footing moss',mesh.data('Torii moss',material),TORII_CENTER,TORII_ANGLE)


def worn_parapet(coll, stone, rng):
    mounts, pointing = Mesh(1), Mesh(1)
    for side in ('left','right'):
        rails=bpy.data.objects[f'Railing {side} posts']
        for footing in vertices(rails.data).reshape(-1,8,3):
            x,y=footing[:,:2].mean(axis=0)
            stone_block(pointing,(x,y,.222),.204,.181,.028,tint('6c7264'),rng)
            mounts.box((x,y,.243),(.122,.087,.017),tint('623d2c'),angle=.08)
            for dx in (-.042,.042):
                p=(x+dx,y,.250)
                mounts.tube([p,(p[0],p[1],.264)],[.010,.009],tint('8b6751'),6)
        curb=bpy.data.objects[f'Curb {side}']
        rows=vertices(curb.data).reshape(-1,4,3)
        for j in range(4,len(rows)-2,8):
            a,b=rows[j,1],rows[j,2]
            t=(rows[j+1,1]-rows[j-1,1])*.065
            t[2]=0.
            a,b=a+np.array([0,0,.0016]),b+np.array([0,0,.0016])
            pointing.face((a-t,b-t,b+t,a+t),tint(rng.choice(('505447','5e5a4b','666b51'))))
    obj(coll,'Irregular coping joints',pointing.data('Concrete joints and repairs',stone))
    obj(coll,'Rusted railing mounts',mounts.data('Bolt-down iron shoes',bpy.data.materials['Rusted iron']))


def torii_puddle_and_clearance(coll):
    water=Mesh()
    x,y,rx,ry=TORII_PUDDLE
    ring=[]
    for j in range(72):
        a=j*TAU/72
        r=float(puddle_radius(m.cos(a),m.sin(a)))
        ring.append((x+rx*r*m.cos(a),y+ry*r*m.sin(a),.016))
    for j in range(72):
        water.face(((x,y,.016),ring[j],ring[(j+1)%72]),tint('758a85'))
    obj(coll,'Torii mirror puddle',water.data('Torii mirror puddle',bpy.data.materials['Puddle']))
    for name,stride in [('Grass',10),('Weeds',8),('Yellow flowers stems',8),('White flowers stems',8),
                        ('Yellow flowers heads',35),('White flowers heads',35)]:
        mesh=bpy.data.objects[name].data
        arr=vertices(mesh).reshape(-1,stride,3)
        px,py=arr[:,0,0],arr[:,0,1]
        tx,ty=px-TORII_CENTER[0],py-TORII_CENTER[1]
        lx=m.cos(TORII_ANGLE)*tx+m.sin(TORII_ANGLE)*ty
        ly=-m.sin(TORII_ANGLE)*tx+m.cos(TORII_ANGLE)*ty
        path=(ly>-3.83)&(ly<.97)&(np.abs(lx-.08*np.sin(ly*1.8)+.12)<.27)
        feet=(np.abs(np.abs(lx)-.8)<.22)&(np.abs(ly)<.23)
        shrine=(np.abs(lx-SHRINE_OFFSET[0])<.54)&(np.abs(ly-1.12-SHRINE_OFFSET[1])<.45)
        du,dv=(px-x)/rx,(py-y)/ry
        pool=np.hypot(du,dv)<puddle_radius(du,dv)
        arr[path|feet|shrine|pool,:,2]-=2.
        mesh.vertices.foreach_set('co',arr.ravel())
        mesh.update()


def polish_opening(scene, directory):
    if scene.get('torii_polish'):
        return False
    coll=collection('Gate of the rain garden')
    rng=random.Random(1742)
    stone=weathered_craft('Torii stone',.77,24.)
    red=vermilion_finish(directory)
    cap=weathered_craft('Torii copper rain cap',.74,42.,.063)
    cap.node_tree.nodes.get('Principled BSDF').inputs['Specular IOR Level'].default_value=.22
    wood=weathered_craft('Shrine cedar',.63,30.,.17)
    posts=Mesh()
    torii_wood(posts)
    obj(coll,'Plain cedar torii',posts.data('Four cedar poles',red),TORII_CENTER,TORII_ANGLE)
    obj(coll,'ToriiReflection',None,TORII_CENTER,TORII_ANGLE)
    shrine_and_approach(coll,stone,wood,cap,rng)
    gate_greenery(coll,rng)
    gate_moss(coll,rng)
    worn_parapet(coll,stone,rng)
    torii_puddle_and_clearance(coll)
    set_camera(coll,'toriiClose',*TORII_CAMERA,31)

    light = bpy.data.lights.new('Warm return off the wet roof','AREA')
    return_light=obj(coll,light.name,light,(-.14,4.14,1.88))
    return_light.rotation_euler=(V((1.15,6.55,1.32))-return_light.location).to_track_quat('-Z','Y').to_euler()
    light.color=(1.,.78,.58)
    light.shape='DISK'
    light.size=3.1
    drive(light,'energy',108.,.0)
    pool=bpy.data.lights.new('Sun pool at the torii','SPOT')
    patch=obj(coll,pool.name,pool,(3.16,10.6,5.95))
    patch.rotation_euler=(V((1.46,6.02,.15))-patch.location).to_track_quat('-Z','Y').to_euler()
    pool.color=(1.,.80,.56)
    pool.spot_size=m.radians(27)
    pool.spot_blend=.76
    pool.shadow_soft_size=.34
    drive(pool,'energy',5900.,.0)
    if scene.get('rooftop_motion'):
        native_cloud_motion(scene)
    animate_shafts(scene,coll)
    scene['torii_polish']=True
    scene.frame_set(1)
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
    exclude=[o for o in scene.objects if o.name.startswith(('Sun shaft','Storm ','District ')) or
             o.name in {'Suspended moisture','Rain streaks','Painted sky','Southern sky'} or
             (o.active_material and o.active_material.name in {'Puddle','Wet paving fringe'})]
    for o in exclude:
        o.hide_render=True
    exposure=scene.animation_data.drivers.find('view_settings.exposure') if scene.animation_data else None
    if exposure:
        exposure.mute=True   # the realtime lightmaps keep their approved exposure
        scene.view_settings.exposure=0.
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
    if exposure:
        exposure.mute=False
    scene.camera=previous
    bpy.data.objects.remove(cam,do_unlink=True)
    scene['Rain']=0.
    scene.frame_set(1)
    return bakes


def replace_grass_mesh(grass, blades, colors):
    original=grass.data
    idx=np.arange(len(blades))*10
    faces=[]
    for j in (0,2,4):
        faces.extend((idx[:,None]+[j,j+1,j+3,j+2]).tolist())
    faces.extend((idx[:,None]+[6,7,8]).tolist())
    mesh=bpy.data.meshes.new('Short tufted rooftop grass')
    mesh.from_pydata(blades.reshape(-1,3).tolist(),[],faces)
    for material in original.materials:
        mesh.materials.append(material)
    attr=mesh.color_attributes.new(name='tint',type='BYTE_COLOR',domain='POINT')
    rgba=np.ones((len(blades)*10,4),np.float32)
    rgba[:,:3]=colors.reshape(-1,3)
    attr.data.foreach_set('color',rgba.ravel())
    grass.data=mesh
    bpy.data.meshes.remove(original)


def thin_grass(scene):
    """Keep the old blade shapes but leave irregular patches of exposed rooftop."""
    if scene.get('short_rooftop_grass'):
        return False
    grass=scene.objects['Grass']
    original=grass.data
    blades=vertices(original).reshape(-1,10,3)
    colors=pigment(original).reshape(-1,10,3)
    roots=blades[:,0]
    x,y=roots[:,0],roots[:,1]
    rng=np.random.default_rng(275)
    cells=rng.random((32,32),dtype=np.float32)
    clumps=.63*sample(cells,1.05*x+13,1.05*y+7,True)+.37*sample(cells,2.3*x+2,2.3*y+17,True)
    cover=smooth((clumps-.19)/.63)
    keep=(roots[:,2]>-.1)&(rng.random(len(roots))<.12+.62*cover)
    blades=blades[keep]
    colors=colors[keep]
    ground=blades[:,:1,2].copy()
    height=blades[:,-1,2]-ground[:,0]
    scale=np.minimum(.35+.22*cover[keep],.43/np.maximum(.01,height))
    blades[:,:,2]=ground+(blades[:,:,2]-ground)*scale[:,None]
    origin=blades[:,:1,:2].copy()
    blades[:,:,0:2]=origin+(blades[:,:,0:2]-origin)*np.sqrt(scale[:,None,None])

    replace_grass_mesh(grass,blades,colors)
    scene['short_rooftop_grass']=True
    print(f'Kept {len(blades):,} grass blades, capped at 0.43 m',flush=True)
    return True


def edge_planting(scene):
    edges=[vertices(scene.objects[f'Curb {side}'].data).reshape(-1,4,3)[:,1,:2]
           for side in ('left','right','stair')]
    rng=np.random.default_rng(402)

    def edge_distance(points):
        distance=np.full(len(points),np.inf)
        for edge in edges:
            for a,b in zip(edge[:-1],edge[1:]):
                direction=b-a
                length=direction@direction
                if length<1e-6:
                    continue
                offset=points-a
                along=np.clip((offset@direction)/length,0.,1.)
                np.minimum(distance,np.linalg.norm(offset-along[:,None]*direction,axis=1),out=distance)
        return distance

    grass=scene.objects['Grass']
    blades=vertices(grass.data).reshape(-1,10,3)
    colors=pigment(grass.data).reshape(-1,10,3)
    positions=blades[:,0,:2]
    margin=.53+.14*np.sin(3.*positions[:,0]+1.7*positions[:,1])
    distance=edge_distance(positions)
    keep=(distance<margin)&(rng.random(len(blades))<.52)
    replace_grass_mesh(grass,blades[keep],colors[keep])

    for name,stride in (('Weeds',8),('Foreground leaves',8),('Yellow flowers stems',8),('White flowers stems',8)):
        mesh=scene.objects[name].data
        parts=vertices(mesh).reshape(-1,stride,3)
        drop=edge_distance(parts[:,0,:2])>.91
        parts[drop,:,2]-=2.
        mesh.vertices.foreach_set('co',parts.ravel())
        mesh.update()
        if name.endswith(' stems'):
            heads=scene.objects[name.removesuffix(' stems')+' heads'].data
            petals=vertices(heads).reshape(-1,35,3)
            petals[drop,:,2]-=2.
            heads.vertices.foreach_set('co',petals.ravel())
            heads.update()
    curb=np.concatenate(edges)
    for plant in scene.objects:
        if not plant.name.startswith(('Buttercup','Lady fern')):
            continue
        xy=np.asarray(plant.location[:2])
        closest=curb[np.argmin(np.linalg.norm(curb-xy,axis=1))]
        if np.linalg.norm(closest-xy)>.85:
            plant.location[:2]=closest+.28*(xy-closest)
    print(f'Paved terrace retains {keep.sum():,} grass blades along the curbs',flush=True)


def wet_pavement(scene):
    if scene.get('paved_rooftop'):
        return False
    edge_planting(scene)
    coll=collection('Rain-washed concrete')
    obj(coll,'Concrete expansion joints',joints.data('Damp screed seams',plain('Crevice',(.074,.085,.083),.92)))
    water=Mesh()
    for x,y,rx,ry in ((-.60,1.40,.65,.65),(2.68,2.25,.76,.65),(3.23,4.61,.87,.66),(.17,5.17,.45,.54)):
        rim=[]
        for i in range(64):
            a=i*TAU/64
            edge=1.+.14*m.sin(3*a+x)+.08*m.sin(7*a+y)+.045*m.sin(11*a)
            rim.append((x+rx*edge*m.cos(a),y+ry*edge*m.sin(a),.017))
        for i in range(len(rim)):
            water.face(((x,y,.017),rim[i],rim[(i+1)%len(rim)]),tint('829599'))
    obj(coll,'Rain puddles on the concrete',water.data('Shallow puddles',bpy.data.materials['Puddle']))
    scene['paved_rooftop']=True
    return True


def finish_wet_paving(scene):
    if scene.get('feathered_wet_paving')==3:
        return False
    stones=scene.objects['Torii footings and approach']
    old=stones.data
    stones.data=approach_stones(random.Random(4134)).data('Setts bedded in the terrace',stones.active_material)
    bpy.data.meshes.remove(old)

    puddle=bpy.data.materials['Puddle']
    verge=bpy.data.materials.get('Wet paving fringe') or plain('Wet paving fringe',(.038,.049,.057),.49)
    for mat in (puddle,verge):
        for node in list(mat.node_tree.nodes):
            if node.type not in ('BSDF_PRINCIPLED','OUTPUT_MATERIAL'):
                mat.node_tree.nodes.remove(node)
        surface=mat.node_tree.nodes.get('Principled BSDF')
        pigment=mat.node_tree.nodes.new('ShaderNodeVertexColor')
        pigment.layer_name='Pigment'
        mat.node_tree.links.new(pigment.outputs['Color'],surface.inputs['Base Color'])
        mat.node_tree.links.new(pigment.outputs['Alpha'],surface.inputs['Alpha'])
        mat.surface_render_method='BLENDED'
    tree=puddle.node_tree
    surface=tree.nodes.get('Principled BSDF')
    surface.inputs['Metallic'].default_value=.33
    surface.inputs['Roughness'].driver_remove('default_value')
    drive(surface.inputs['Roughness'],'default_value',.12,.19)
    ripples=tree.nodes.new('ShaderNodeTexNoise')
    ripples.noise_dimensions='4D'
    ripples.inputs['Scale'].default_value=41.
    coords=tree.nodes.new('ShaderNodeTexCoord')
    tree.links.new(coords.outputs['Object'],ripples.inputs['Vector'])
    tree.links.new(time_value(tree,'Rain ripples','frame*.035'),ripples.inputs['W'])
    bump=tree.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value=.18
    bump.inputs['Distance'].default_value=.008
    tree.links.new(ripples.outputs['Fac'],bump.inputs['Height'])
    tree.links.new(bump.outputs['Normal'],surface.inputs['Normal'])
    tree.links.new(bump.outputs['Normal'],surface.inputs['Coat Normal'])

    def pool_mesh(name, specs, material, feather):
        mesh=Mesh()
        coverage=[]
        for x,y,rx,ry in specs:
            n=52
            rim=[]
            for i in range(n):
                a=i*TAU/n
                r=float(puddle_radius(m.cos(a),m.sin(a)))*(.98+.09*m.sin(3*a+x)+.06*m.sin(9*a+y))
                rim.append((rx*r*m.cos(a),ry*r*m.sin(a)))
            height=.008 if feather else .016
            # Water fades over the outer ~45% of its radius into a wider, darker wet margin.
            scales=(.80,1.05,1.40) if feather else (.55,.82,1.)
            opacity=(.64,.50,0.) if feather else (.91,.58,0.)
            color=tint('363f42' if feather else '39484d')
            rings=[[(x+s*dx,y+s*dy,height) for dx,dy in rim] for s in scales]
            for j in range(n):
                k=(j+1)%n
                mesh.face(((x,y,height),rings[0][j],rings[0][k]),color)
                coverage.extend([opacity[0]]*3)
                for row in (0,1):
                    a,b=rings[row],rings[row+1]
                    mesh.face((a[j],b[j],b[k],a[k]),color)
                    coverage.extend([opacity[row],opacity[row+1],opacity[row+1],opacity[row]])
        data=mesh.data(name,material)
        rgba=np.ones((len(coverage),4),np.float32)
        rgba[:,:3]=np.asarray(mesh.colors,dtype=np.float32)/255
        rgba[:,3]=coverage
        data.color_attributes['Pigment'].data.foreach_set('color_srgb',rgba.ravel())
        return data

    puddles_by_name={
        'Standing water':[(x,y,rx*.91,ry*.83) for x,y,rx,ry in PUDDLES],
        'Torii mirror puddle':[TORII_PUDDLE],
        'Rain puddles on the concrete':[(-.60,1.40,.54,.51),(2.68,2.25,.69,.51),(3.23,4.61,.73,.52),(.17,5.17,.40,.46)],
    }
    coll=scene.objects['Rain puddles on the concrete'].users_collection[0]
    for name,specs in puddles_by_name.items():
        part=scene.objects[name]
        old=part.data
        part.data=pool_mesh(name,specs,puddle,False)
        part.visible_shadow=False
        bpy.data.meshes.remove(old)
        damp_name=name+' damp margin'
        damp_data=pool_mesh(damp_name,specs,verge,True)
        damp=scene.objects.get(damp_name)
        if damp:
            old=damp.data
            damp.data=damp_data
            bpy.data.meshes.remove(old)
        else:
            damp=obj(coll,damp_name,damp_data)
        damp.visible_shadow=False
    scene['feathered_wet_paving']=3
    return True


def paving_texture(slab):
    """The baked UVs share the roof's metre coordinates with its drains and seams."""
    size=2048
    x=CANOPY_MIN[0]+(np.arange(size,dtype=np.float32)+.5)*CANOPY_SIZE/size
    y=CANOPY_MIN[1]+(size-np.arange(size,dtype=np.float32)-.5)*CANOPY_SIZE/size
    u,v=np.meshgrid(x,y)
    lattice=np.random.default_rng(4189).random((128,128),dtype=np.float32)

    def noise(scale,xoff,yoff):
        return sample(lattice,u*scale+xoff,v*scale+yoff,True)

    def distance(paths,radius):
        result=np.full(u.shape,radius,np.float32)
        for path in paths:
            for (ax,ay),(bx,by) in zip(path,path[1:]):
                ix=np.flatnonzero((x>min(ax,bx)-radius)&(x<max(ax,bx)+radius))
                iy=np.flatnonzero((y>min(ay,by)-radius)&(y<max(ay,by)+radius))
                area=np.ix_(iy,ix)
                dx,dy=bx-ax,by-ay
                if dx*dx+dy*dy<1.e-7:
                    continue
                a,b=u[area]-ax,v[area]-ay
                t=np.clip((a*dx+b*dy)/(dx*dx+dy*dy),0.,1.)
                result[area]=np.minimum(result[area],np.hypot(a-t*dx,b-t*dy))
        return result

    blotch=noise(.83,10,38)
    mottle=noise(2.7,44,3)
    grit=noise(26.,21,69)
    film=noise(3.8,90,12)
    horizontal=np.min([abs(v-row) for row in PAVING_ROWS],axis=0)
    row=np.searchsorted(PAVING_ROWS,v)
    across=u+2.1-((row-1)%2)*.43
    column=np.floor(across/1.43)
    vertical=abs((across+.715)%1.43-.715)
    joint=np.minimum(horizontal,vertical)
    # Real grooves and worn arrises are modelled (worn_arrises); moss, grout and hairlines
    # are drawn by paving_shader() from the distance fields returned here.
    arris=smooth((.026+.016*(noise(41.,7,51)-.5)-joint)*110.)
    corner=smooth((.06-np.maximum(horizontal,vertical))*25.)

    border=deck_outline(slab).tolist()
    edge=distance([border+[border[0]]],.65)
    rng=np.random.default_rng(5150)
    hairlines=[]
    for _ in range(14):
        # Start on a joint and wander 12-35 cm into the slab.
        r=int(rng.integers(1,len(PAVING_ROWS)-1))
        y0=PAVING_ROWS[r]+rng.choice((-1,1))*SEAM[0]
        x0=float(rng.uniform(-1.6,4.6))
        heading=m.pi/2*(1 if y0>PAVING_ROWS[r] else -1)+rng.uniform(-.7,.7)
        path=[(x0,y0)]
        for _ in range(int(rng.integers(5,15))):
            heading+=rng.uniform(-.45,.45)
            path.append((path[-1][0]+.025*m.cos(heading),path[-1][1]+.025*m.sin(heading)))
        hairlines.append(tuple(path))
    cracks=distance((
        ((.91,.65),(1.00,.79),(1.14,.88),(1.12,1.04),(1.29,1.17),(1.32,1.36)),
        ((1.12,1.04),(1.01,1.13),(.91,1.16),(.89,1.28)),
        ((-1.47,1.92),(-1.38,2.11),(-1.16,2.19),(-1.07,2.37),(-.91,2.40),(-.79,2.54)),
        ((-1.16,2.19),(-1.04,2.10),(-.94,2.12)),
        ((2.66,3.24),(2.60,3.45),(2.76,3.64),(2.72,3.78),(2.93,3.86)),
        ((3.27,4.55),(3.46,4.37),(3.63,4.29),(3.75,4.34)),
        ((-.65,5.83),(-.51,5.61),(-.45,5.46),(-.26,5.38)),
        *hairlines,
    ),.04)
    chip=np.zeros_like(u)
    for px,py in ((.75,.65),(2.62,3.24)):
        local=np.abs(u-px)*.76+np.abs(v-py)
        np.maximum(chip,smooth((.075-local+.028*(grit-.5))*33.),out=chip)
    drains=np.zeros_like(u)
    for px,py in ((1.98,3.1),(4.44,5.32)):
        radius=np.hypot((u-px)*.93,(v-py)*1.51)
        drains=np.maximum(drains,smooth((.77-radius+film*.29)*1.63))
    streaks=smooth((.55-blotch+.46*(film-.5))*2.8)
    old_water=smooth((.47-blotch+.24*(film-.5))*3.9)
    for px,py,rx,ry in PUDDLES+[TORII_PUDDLE]:
        radius=np.hypot((u-px)/(rx*1.65),(v-py)/(ry*1.65))
        scar=smooth((1.08-radius)*2.4)*smooth((radius-.29)*2.8)
        np.maximum(old_water,.68*scar*(.48+.52*film),out=old_water)
    # Tide marks: a thin darker rim where each dried stain stopped spreading.
    tide=np.exp(-((old_water-.42)*11.)**2)*smooth(old_water*6.)
    edge_grime=smooth((.46-edge)*2.5)*(.54+.46*film)
    # Pigment only, three scales: broad mottling (about +-10%), stains and tide marks, then
    # aggregate in the shader. No painted joint shadow or crack occlusion.
    tone=155.+8.*np.sin(row*3.07+column*2.20)+24.*(blotch-.5)+20.*(mottle-.5)+9.*(grit-.5)
    tone-=28.*old_water+13.*tide+18.*streaks+36.*drains+32.*edge_grime+10.*corner
    concrete=np.stack((tone+3.,tone+4.5,tone+1.),axis=2)
    color=np.clip(concrete*.85,10,240)
    height=.0016*(grit-.5)+.0005*(mottle-.5)-.0065*chip
    roughness=np.clip(.264+.055*(film-.5)+.030*(grit-.5)+.020*arris
                      -.080*old_water-.057*drains,.15,.33)
    crossing=np.minimum(np.maximum(horizontal,vertical),.25)/.25
    fields=np.stack((np.minimum(joint,.10)/.10,edge/.65,cracks/.04,crossing),axis=2)
    return color,height,roughness,fields


def packed_fields(directory, name, data):
    """16-bit linear PNG: distance fields stay exact under bilinear filtering."""
    path=directory/(name+'.png')
    height,width=data.shape[:2]
    writer=oiio.ImageOutput.create(str(path))
    writer.open(str(path),oiio.ImageSpec(width,height,data.shape[2],oiio.UINT16))
    writer.write_image(np.ascontiguousarray(np.clip(data,0,1)*65535.,dtype=np.uint16))
    writer.close()
    image=bpy.data.images.load(str(path))
    image.colorspace_settings.name='Non-Color'
    image.pack()
    image.filepath='//'+path.name
    return image


def paving_shader(tree, pigment, fields, crossings, relief, gloss):
    """Moss, grout, hairlines, aggregate and wetness at full Cycles resolution over the baked maps.
    fields holds distances: joint (R, /0.10 m), roof edge (G, /0.65 m) and crack (B, /0.04 m);
    crossings holds the distance to the nearest joint crossing (/0.25 m). Wetness follows the scene's Rain: 0.35 in sun, 1 in rain."""
    N,link=tree.nodes,tree.links.new
    socket=bpy.types.NodeSocket

    def feed(n,values):
        for key,value in values.items():
            if isinstance(value,socket):
                link(value,n.inputs[key])
            else:
                n.inputs[key].default_value=value
        return n

    def op(kind,a,b=0.):
        n=N.new('ShaderNodeMath')
        n.operation=kind
        return feed(n,{0:a,1:b}).outputs[0]

    def ramp(value,lo,hi,to=(0.,1.),smooth=True):
        n=N.new('ShaderNodeMapRange')
        n.interpolation_type='SMOOTHSTEP' if smooth else 'LINEAR'
        return feed(n,{'Value':value,'From Min':lo,'From Max':hi,'To Min':to[0],'To Max':to[1]}).outputs['Result']

    def noise(scale,detail=2.,rough=.5):
        return feed(N.new('ShaderNodeTexNoise'),{'Vector':where,'Scale':scale,'Detail':detail,'Roughness':rough}).outputs['Fac']

    def mix(a,b,factor,blend='MIX'):
        n=N.new('ShaderNodeMix')
        n.data_type='RGBA'
        n.blend_type=blend
        a_in,b_in=[i for i in n.inputs if i.type=='RGBA']
        for target,value in ((a_in,a),(b_in,b)):
            if isinstance(value,socket):
                link(value,target)
            else:
                target.default_value=value
        feed(n,{'Factor':factor})
        return next(o for o in n.outputs if o.type=='RGBA')

    def image(img,interp='Cubic'):
        n=N.new('ShaderNodeTexImage')
        n.image=img
        n.interpolation=interp
        return n

    def stones(scale):
        cells=feed(N.new('ShaderNodeTexVoronoi'),{'Vector':where,'Scale':scale})
        pick=feed(N.new('ShaderNodeSeparateColor'),{'Color':cells.outputs['Color']}).outputs[0]
        return cells.outputs['Distance'],pick

    surface=N.get('Principled BSDF')
    where=N.new('ShaderNodeTexCoord').outputs['Object']
    wetness=N.new('ShaderNodeValue')
    wetness.label='Wetness'
    drive(wetness.outputs[0],'default_value',.35,1.)
    wet=wetness.outputs[0]
    field=image(fields,'Linear')
    distances=feed(N.new('ShaderNodeSeparateColor'),{'Color':field.outputs['Color']}).outputs
    joint,edge,crack=op('MULTIPLY',distances[0],.10),op('MULTIPLY',distances[1],.65),op('MULTIPLY',distances[2],.04)
    crossing=op('MULTIPLY',feed(N.new('ShaderNodeSeparateColor'),{'Color':image(crossings,'Linear').outputs['Color']}).outputs[0],.25)

    # Moss: 0-5 cm wide along each joint with bare gaps, fullest at crossings and corners,
    # along the shaded parapet edge and in cracks. Lumpy edges, no pixel scatter.
    hub=ramp(crossing,.03,.20,(1.,0.))
    reach=op('ADD',ramp(noise(4.,3.),.38,.68,(-.006,.05)),op('MULTIPLY',hub,.03))
    reach=op('ADD',reach,op('MULTIPLY',op('SUBTRACT',noise(30.,6.,.6),.5),.016))
    from_joint=ramp(joint,op('SUBTRACT',reach,.004),op('ADD',reach,.008),(1.,0.))
    # Keep each upper bound above its lower one, or Map Range inverts in the bare gaps.
    from_edge=ramp(edge,.06,op('MAXIMUM',op('ADD',op('MULTIPLY',reach,3.),.02),.07),(1.,0.))
    from_crack=op('MULTIPLY',ramp(crack,.002,op('MAXIMUM',op('MULTIPLY',reach,.5),.003),(1.,0.)),.7)
    reach_mask=op('MAXIMUM',op('MAXIMUM',from_joint,from_edge),from_crack)
    growth=op('ADD',reach_mask,op('MULTIPLY',op('SUBTRACT',noise(70.,5.,.55),.5),.5))
    core=ramp(growth,.48,.6)
    # The border breaks into sparse lumps and dots over 5-10 mm rather than a cut line.
    fringe=op('MULTIPLY',ramp(growth,.30,.48),ramp(noise(260.,3.,.6),.58,.66))
    moss=op('MAXIMUM',core,fringe)
    # Contact shadow on the slab around and under each patch.
    halo=op('MULTIPLY',ramp(growth,.22,.5),op('SUBTRACT',1.,moss))
    root=ramp(joint,.007,.016,(1.,0.))
    moss_color=mix((.026,.040,.016,1),(.095,.115,.030,1),ramp(noise(9.,3.),.35,.65))
    moss_color=mix(moss_color,(.060,.085,.024,1),op('MULTIPLY',ramp(noise(45.,4.),.4,.7),.4))
    moss_color=mix(moss_color,(.008,.011,.006,1),op('MULTIPLY',root,.85))
    soaked=feed(N.new('ShaderNodeHueSaturation'),{'Color':moss_color,'Saturation':1.35,'Value':.8})
    moss_color=mix(moss_color,soaked.outputs['Color'],ramp(wet,.6,1.))
    lumps=noise(140.,4.)
    cushion=op('MULTIPLY',moss,op('ADD',.5,op('MULTIPLY',lumps,.8)))
    # Cavities between the lumps stay dark under grazing light.
    moss_color=mix(moss_color,(.45,.45,.45,1),op('MULTIPLY',ramp(lumps,.55,.3),.8),'MULTIPLY')

    # Grout bed: anything below the arris is darker, gritty silt.
    depth=feed(N.new('ShaderNodeSeparateXYZ'),{'Vector':where}).outputs['Z']
    groove=ramp(depth,-.0028,-.0048)
    base=image(pigment).outputs['Color']
    grout=mix(base,ramp(noise(520.,2.),.3,.7,(.30,.62),False),1.,'MULTIPLY')
    # Bevel facets: rough, darker and patchy so the lip only catches light in places.
    facing=feed(N.new('ShaderNodeSeparateXYZ'),{'Vector':N.new('ShaderNodeNewGeometry').outputs['Normal']}).outputs['Z']
    # Joint walls are silt-stained too; lit, they drew a continuous chalk line.
    bevel=ramp(facing,.975,.9)
    # Silt sits along the bevel in runs, broken by lighter chips: no continuous strip.
    dull=op('MULTIPLY',bevel,ramp(noise(40.,4.,.6),.3,.62,(.35,1.)))
    dull=op('MAXIMUM',dull,op('MULTIPLY',ramp(facing,.3,.1),ramp(noise(18.,3.),.3,.7,(.75,1.))))
    # Hairlines: 0.8-5 mm wide, wider where they open into the older cracks.
    width=ramp(noise(7.,2.),.35,.75,(.0004,.0025))
    hair=ramp(crack,op('MULTIPLY',width,.35),width,(1.,0.))
    # Aggregate: sparse stones of mixed size, densest in patches, and a few larger ones.
    small,small_pick=stones(140.)
    patch=op('MULTIPLY',op('SUBTRACT',noise(3.,2.),.5),.5)
    fine_stone=op('MULTIPLY',ramp(small,0.,op('ADD',.18,op('MULTIPLY',small_pick,.3)),(1.,0.)),
                  ramp(op('ADD',small_pick,patch),.66,.78))
    large,large_pick=stones(28.)
    big_stone=op('MULTIPLY',ramp(large,0.,op('ADD',.2,op('MULTIPLY',large_pick,.15)),(1.,0.)),ramp(large_pick,.935,.955))
    aggregate=op('ADD',op('MULTIPLY',fine_stone,.3),op('MULTIPLY',big_stone,.7))

    color=mix(base,ramp(small_pick,0.,1.,(.97,1.03),False),1.,'MULTIPLY')
    color=mix(color,ramp(large_pick,.9,1.,(.95,1.22),False),big_stone,'MULTIPLY')
    color=mix(color,grout,groove)
    color=mix(color,(.11,.105,.095,1),op('MULTIPLY',hair,.7))
    color=mix(color,(.28,.28,.27,1),dull,'MULTIPLY')
    color=mix(color,(.62,.62,.62,1),halo,'MULTIPLY')
    # Wet concrete darkens and glosses; worn lips and exposed stones dry first.
    dry_lip=ramp(joint,.009,.035,(1.,0.))
    relief_map=image(relief)
    lows=ramp(feed(N.new('ShaderNodeSeparateColor'),{'Color':relief_map.outputs['Color']}).outputs[0],.74,.6,(.8,1.15),False)
    wet_mask=op('MULTIPLY',op('MULTIPLY',wet,op('SUBTRACT',1.,op('MULTIPLY',dry_lip,.75))),
                op('SUBTRACT',1.,op('MULTIPLY',aggregate,.5)))
    wet_mask=op('MINIMUM',op('MULTIPLY',wet_mask,lows),1.)
    # About 35% darker in full rain than the sun state.
    color=mix(color,(.68,.68,.68,1),wet_mask,'MULTIPLY')
    link(mix(color,moss_color,moss),surface.inputs['Base Color'])
    gloss_map=image(gloss).outputs['Color']
    roughness=mix(op('ADD',gloss_map,.3),op('ADD',op('MULTIPLY',gloss_map,.25),.04),wet_mask)
    roughness=op('MAXIMUM',op('MAXIMUM',roughness,op('MULTIPLY',moss,.66)),op('MULTIPLY',groove,.72))
    link(op('MAXIMUM',roughness,op('MULTIPLY',dull,.88)),surface.inputs['Roughness'])
    coat=op('MULTIPLY',op('MULTIPLY',wet_mask,op('SUBTRACT',1.,moss)),op('SUBTRACT',1.,groove))
    link(op('MULTIPLY',op('MULTIPLY',coat,op('SUBTRACT',1.,dull)),.9),surface.inputs['Coat Weight'])
    surface.inputs['Coat Roughness'].default_value=.06
    broad_bump=feed(N.new('ShaderNodeBump'),{'Height':relief_map.outputs['Color'],'Distance':.020,'Strength':.76})
    relief_fine=op('ADD',op('MULTIPLY',aggregate,.35),op('MULTIPLY',noise(900.,2.),.12))
    relief_fine=op('ADD',relief_fine,op('MULTIPLY',cushion,4.5))
    relief_fine=op('SUBTRACT',relief_fine,op('MULTIPLY',hair,1.4))
    fine_bump=feed(N.new('ShaderNodeBump'),{'Height':relief_fine,'Distance':.0007,'Strength':.45,
                                            'Normal':broad_bump.outputs['Normal']})
    link(fine_bump.outputs['Normal'],surface.inputs['Normal'])


def weathered_floor(scene,directory):
    slab=scene.objects['Roof slab']
    color,height,roughness,fields=paving_texture(slab)
    if scene.get('weathered_paving_atlas')==7:
        return height,roughness,False
    seam=scene.objects.get('Concrete expansion joints')
    if seam:
        bpy.data.objects.remove(seam,do_unlink=True)
    stones=scene.objects['Torii footings and approach']
    old=stones.data
    stones.data=approach_stones(random.Random(4134)).data('Weathered setts bedded in the terrace',stones.active_material)
    bpy.data.meshes.remove(old)
    uv=slab.data.uv_layers.get('Weathered paving coordinates') or slab.data.uv_layers.new(name='Weathered paving coordinates')
    for loop in slab.data.loops:
        x,y,_=slab.data.vertices[loop.vertex_index].co
        uv.data[loop.index].uv=((x-CANOPY_MIN[0])/CANOPY_SIZE,(y-CANOPY_MIN[1])/CANOPY_SIZE)
    slab.data.uv_layers.active=uv
    uv.active_render=True
    mat=plain('Rain-polished roof paving',(.17,.19,.18),.26)
    slab.data.materials[0]=mat
    paving_shader(mat.node_tree,
                  packed_jpeg(directory,'Weathered paving pigment',color),
                  packed_fields(directory,'Paving joint, edge and crack distances',fields[:,:,:3]),
                  packed_fields(directory,'Paving joint crossing distance',np.repeat(fields[:,:,3:],3,axis=2)),
                  packed_jpeg(directory,'Weathered paving height',np.repeat(((height+.014)/.020*255.)[:,:,None],3,axis=2),True),
                  packed_jpeg(directory,'Weathered paving roughness',np.repeat(roughness[:,:,None]*255.,3,axis=2),True))
    scene['weathered_paving_atlas']=7
    return height,roughness,True


def rain_exposure(scene):
    """Half a stop more exposure in full rain so the torii red and the plants survive the grade."""
    if scene.animation_data and scene.animation_data.drivers.find('view_settings.exposure'):
        return False
    drive(scene,'view_settings.exposure',0.,.5)
    return True


def closed_storm_cover(scene):
    """Cycles counterpart of the realtime closed cover: the storm atlas on a sphere between the
    cloud shells and the painted dome, transparent in sun and closed over the opening in rain."""
    if scene.objects.get('Storm closed cover'):
        return False
    bm=bmesh.new()
    bmesh.ops.create_uvsphere(bm,u_segments=64,v_segments=32,radius=250.)
    mesh=bpy.data.meshes.new('Storm closed cover')
    bm.to_mesh(mesh)
    bm.free()
    mat=bpy.data.materials.new('Storm closed cover')
    mat.use_nodes=True
    tree=mat.node_tree
    nodes,link=tree.nodes,tree.links.new
    nodes.remove(nodes.get('Principled BSDF'))
    def math(kind,a,b=0.):
        n=nodes.new('ShaderNodeMath')
        n.operation=kind
        for socket,value in zip(n.inputs,(a,b)):
            if isinstance(value,bpy.types.NodeSocket):
                link(value,socket)
            else:
                socket.default_value=value
        return n.outputs[0]
    ray=nodes.new('ShaderNodeVectorMath')
    ray.operation='NORMALIZE'
    link(nodes.new('ShaderNodeTexCoord').outputs['Object'],ray.inputs[0])
    x,y,z=nodes.new('ShaderNodeSeparateXYZ').outputs
    link(ray.outputs['Vector'],x.node.inputs[0])
    # Same equirectangular layout the realtime shaders read: azimuth from +Y toward +X.
    u=math('ADD',.5,math('DIVIDE',math('ARCTAN2',x,y),TAU))
    v=math('ADD',.5,math('DIVIDE',math('ARCSINE',z),m.pi))
    where=nodes.new('ShaderNodeCombineXYZ')
    link(u,where.inputs[0])
    link(v,where.inputs[1])
    atlas=nodes.new('ShaderNodeTexImage')
    atlas.image=next(n.image for n in bpy.data.materials['Storm cloud cover'].node_tree.nodes if n.type=='TEX_IMAGE')
    link(where.outputs[0],atlas.inputs['Vector'])
    glow=nodes.new('ShaderNodeEmission')
    glow.name='Emission'
    link(atlas.outputs['Color'],glow.inputs['Color'])
    source=bpy.data.materials['Storm cloud cover'].node_tree.animation_data.drivers.find('nodes["Emission"].inputs[1].default_value')
    tree.animation_data_create()
    tree.animation_data.drivers.from_existing(src_driver=source)
    cover=nodes.new('ShaderNodeMixShader')
    drive(cover.inputs[0],'default_value',0.,1.)
    link(nodes.new('ShaderNodeBsdfTransparent').outputs[0],cover.inputs[1])
    link(glow.outputs[0],cover.inputs[2])
    link(cover.outputs[0],nodes['Material Output'].inputs['Surface'])
    mesh.materials.append(mat)
    sky=bpy.data.objects.new('Storm closed cover',mesh)
    scene.objects['Storm canopy'].users_collection[0].objects.link(sky)
    sky.visible_shadow=False
    return True


def dark_scupper(scene):
    """The grate was sharing the railings' orange enamel; make it dark, wet, rusted iron."""
    if scene.get('dark_scupper')==2:
        return False
    grate=scene.objects['Grated scupper']
    mat=bpy.data.materials.get('Scupper iron')
    if mat is None:
        mat=build_scupper_iron()
    grate.data.materials[0]=mat
    # The web tier multiplies this pigment over the oxide atlas cell: visible rust, not black.
    pigment=grate.data.color_attributes['Pigment']
    rgba=np.tile((.40,.27,.19,1.),(len(pigment.data),1)).astype(np.float32)
    rgba[:,:3]*=np.random.default_rng(31).uniform(.8,1.15,(len(rgba),1))
    pigment.data.foreach_set('color_srgb',rgba.ravel())
    scene['dark_scupper']=2
    return True


def build_scupper_iron():
    mat=bpy.data.materials.new('Scupper iron')
    mat.use_nodes=True
    nodes=mat.node_tree.nodes
    surface=nodes.get('Principled BSDF')
    rust=nodes.new('ShaderNodeTexNoise')
    rust.inputs['Scale'].default_value=60.
    rust.inputs['Detail'].default_value=6.
    shade=nodes.new('ShaderNodeValToRGB')
    shade.color_ramp.elements[0].color=(.016,.015,.014,1)
    shade.color_ramp.elements[1].color=(.046,.029,.018,1)
    mat.node_tree.links.new(rust.outputs['Fac'],shade.inputs['Fac'])
    mat.node_tree.links.new(shade.outputs['Color'],surface.inputs['Base Color'])
    surface.inputs['Metallic'].default_value=.25
    surface.inputs['Roughness'].default_value=.62
    surface.inputs['Coat Weight'].default_value=.45
    surface.inputs['Coat Roughness'].default_value=.07
    return mat


def seam_cutter():
    """Boxes along the same joints paving_texture() lays out."""
    g=Mesh()
    w,top=2*SEAM[0],.01
    h,z=top+SEAM[1],(top-SEAM[1])/2
    bands=(-4.5,)+PAVING_ROWS+(9.5,)
    for row,(lo,hi) in enumerate(zip(bands,bands[1:])):
        off=2.1-((row-1)%2)*.43
        for k in range(-2,9):
            g.box((1.43*k-off,(lo+hi)/2,z),(w,hi-lo+w,h),(128,128,128))
    for y in PAVING_ROWS:
        g.box((2.,y,z),(16.,w,h),(128,128,128))
    return g


def joint_gaps(x, y):
    """Signed offsets from (x, y) to the nearest row joint and to the nearest cross joint of its row."""
    dh=min(PAVING_ROWS,key=lambda r:abs(y-r))-y
    off=2.1-((bisect_left(PAVING_ROWS,y)-1)%2)*.43
    return dh,round((x+off)/1.43)*1.43-off-x


def joint_offset(x, y):
    """Horizontal vector from (x, y) to the centre line of the nearest paving joint."""
    dh,dv=joint_gaps(x,y)
    return (0.,dh) if abs(dh)<abs(dv) else (dv,0.)


def worn_arrises(bm, spacing=.03, eyes=()):
    """Bevel every joint arris at `spacing` resolution (coarser with distance from `eyes`), then wear it: a wavy rounded lip and sparse chips.
    The top ring only moves sideways, so each slab top stays one flat face."""
    def ease(t):
        t=min(max(t,0.),1.)
        return t*t*(3-2*t)

    def arrises():
        bm.normal_update()
        found=[]
        for e in bm.edges:
            a,b=e.verts
            if a.co.z<-1e-5 or b.co.z<-1e-5:
                continue
            normals=[f.normal.z for f in e.link_faces]
            if not (any(abs(n)<.1 for n in normals) and any(n>.9 for n in normals)):
                continue
            mid=(a.co+b.co)/2
            if abs(m.hypot(*joint_offset(mid.x,mid.y))-SEAM[0])<1e-3:
                found.append(e)
        return found

    for e in arrises():
        mid=(e.verts[0].co+e.verts[1].co)/2
        near=min((m.hypot(mid.x-x,mid.y-y) for x,y in eyes),default=0.)
        cuts=int(e.calc_length()/(spacing*max(1.,(near/1.5)**2)))
        if cuts:
            bmesh.ops.subdivide_edges(bm,edges=[e],cuts=cuts)
    edges=arrises()
    assert edges,'no joint arrises found on the roof deck'
    verts=list({v for e in edges for v in e.verts})
    faces=bmesh.ops.bevel(bm,geom=verts+edges,offset=SEAM[2],offset_type='OFFSET',segments=2,
                          profile=.5,affect='EDGES',clamp_overlap=True)['faces']
    for v in {v for f in faces for v in f.verts}:
        dx,dy=joint_offset(v.co.x,v.co.y)
        d=m.hypot(dx,dy)
        if d<1e-5:
            continue
        inward=V((-dx/d,-dy/d,0.))
        s,line,side=(v.co.x,v.co.y+dy,dy) if dx==0. else (v.co.y,v.co.x+dx,dx)
        side=1. if side>0 else -1.
        wear=.0010+.0030*ease(.5+.8*fbm.noise(V((s*23.,line*7.1+side*2.3,1.7))))
        chip=ease((fbm.noise(V((s*8.,line*5.3+side*3.1,4.2)))-.18)*4.)
        # Most slab corners are knocked off too, each by its own amount.
        gh,gv=joint_gaps(v.co.x,v.co.y)
        knock=fbm.noise(V(((v.co.x+gv)*3.1+m.copysign(.7,-gv),(v.co.y+gh)*2.7+m.copysign(.7,-gh),9.)))
        chip=max(chip,ease((.05-max(abs(gh),abs(gv)))/.035)*ease((knock+.35)*2.))
        if v.co.z>-1e-5:
            v.co+=inward*(.6*wear+.020*chip)
        elif abs(d-SEAM[0])<2e-4:
            v.co.z-=min(.7*wear+.0065*chip,SEAM[1]-SEAM[2]-.001)
        else:
            v.co+=inward*(.8*wear+.011*chip)
            v.co.z-=min(.35*wear+.0045*chip,SEAM[1]-SEAM[2]-.0015)


def cut_deck(slab, spacing=.03, eyes=()):
    """Cut real joints into a flat deck object: grooves SEAM deep with a worn, bevelled arris."""
    scene=bpy.context.scene
    data=seam_cutter().data('Seam cutter',slab.active_material)
    bm=bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5)
    bm.to_mesh(data)
    bm.free()
    knife=bpy.data.objects.new('Seam cutter',data)
    scene.collection.objects.link(knife)
    depth=slab.modifiers.new('Slab depth','SOLIDIFY')
    depth.thickness=.03
    depth.offset=-1 if slab.data.polygons[0].normal.z>0 else 1
    cut=slab.modifiers.new('Recessed joints','BOOLEAN')
    cut.object=knife
    cut.operation='DIFFERENCE'
    cut.solver='EXACT'
    cut.use_self=True
    cut.use_hole_tolerant=True
    graph=bpy.context.evaluated_depsgraph_get()
    mesh=bpy.data.meshes.new_from_object(slab.evaluated_get(graph),preserve_all_data_layers=True,depsgraph=graph)
    old=slab.data
    slab.modifiers.clear()
    slab.data=mesh
    bpy.data.meshes.remove(old)
    mesh.name='Roof deck with recessed joints'
    bpy.data.objects.remove(knife,do_unlink=True)
    bpy.data.meshes.remove(data)
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.normal.z<-.9],context='FACES')
    worn_arrises(bm,spacing,eyes)
    bm.to_mesh(mesh)
    bm.free()
    print(f'Roof deck: {len(mesh.vertices)} vertices, {sum(len(p.vertices)-2 for p in mesh.polygons)} triangles',flush=True)
    return mesh


def flat_deck(outline, material):
    mesh=bpy.data.meshes.new('Roof deck')
    mesh.from_pydata([(x,y,0.) for x,y in outline],[],[list(range(len(outline)))])
    mesh.materials.append(material)
    return mesh


def recessed_seams(scene):
    if scene.get('recessed_seams')==2:
        return False
    slab=scene.objects['Roof slab']
    if 'deck_outline' in slab:
        # Recut an older pass from the flat terrace outline.
        old=slab.data
        slab.data=flat_deck(deck_outline(slab),old.materials[0])
        bpy.data.meshes.remove(old)
    else:
        slab['deck_outline']=deck_outline(slab).ravel().tolist()
    cut_deck(slab)
    scene['recessed_seams']=2
    return True


def web_deck(source, material, spacing, eyes=()):
    """A lighter recut of the deck for one web tier, from the outline kept on the Blender deck."""
    deck=bpy.data.objects.new('Web roof deck',flat_deck(deck_outline(source),material))
    bpy.context.scene.collection.objects.link(deck)
    mesh=cut_deck(deck,spacing,eyes)
    bpy.data.objects.remove(deck,do_unlink=True)
    uv_mesh(mesh,'ground')
    return mesh


def slab_preview(out):
    """Seam and arris check under a temporary grazing sun: textured, then neutral grey. Never saved."""
    scene=bpy.context.scene
    keep={'Roof slab','Grated scupper','Cracked screed','Torii footings and approach'}
    for o in scene.objects:
        o.hide_render=o.type!='CAMERA' and o.name not in keep
    world=bpy.data.worlds.new('Slab test fill')
    world.use_nodes=True
    bg=world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value=(.55,.60,.68,1)
    bg.inputs['Strength'].default_value=.06
    scene.world=world
    lamp=bpy.data.lights.new('Grazing test light','SUN')
    lamp.energy=9.
    lamp.angle=m.radians(1.5)
    light=obj(scene.collection,'Grazing test light',lamp)
    low=m.radians(6)
    travel=V((.72,-.69,0)).normalized()*m.cos(low)+V((0,0,-m.sin(low)))
    light.rotation_euler=travel.to_track_quat('-Z','Y').to_euler()
    set_camera(scene.collection,'Slab test',(.45,2.45,.55),(1.5,3.75,0),40)
    gpu()
    out.mkdir(parents=True,exist_ok=True)
    still('Slab test',out/'Slab test - Textured grazing.png',2560,64)
    still('Slab test',out/'Slab test - Wet grazing.png',2560,64,rain=1)
    surface=scene.objects['Roof slab'].active_material.node_tree.nodes['Principled BSDF']
    for link in list(surface.inputs['Base Color'].links):
        surface.id_data.links.remove(link)
    surface.inputs['Base Color'].default_value=(.2,.2,.2,1)
    still('Slab test',out/'Slab test - Neutral grazing.png',2560,64)


def polish_storm_light(scene):
    if scene.get('wide_storm_light'):
        return False
    coll=scene.objects['Sun pool at the torii'].users_collection[0]
    animate_shafts(scene,coll)
    sun=scene.objects['Sun'].data
    sun.driver_remove('energy')
    drive(sun,'energy',.19,.17)
    bg=scene.world.node_tree.nodes['Background']
    bg.inputs['Strength'].driver_remove('default_value')
    drive(bg.inputs['Strength'],'default_value',.275,.52)
    pool=scene.objects['Sun pool at the torii'].data
    pool.spot_size=m.radians(40)
    pool.spot_blend=.83
    pool.color=(1.,.82,.58)
    pool.driver_remove('energy')
    drive(pool,'energy',12500.,0.)
    meadow=scene.objects['Sunlit meadow'].data
    meadow.spot_size=m.radians(17)
    meadow.driver_remove('energy')
    drive(meadow,'energy',37800.,0.)
    water=bpy.data.materials['Puddle'].node_tree.nodes.get('Principled BSDF')
    water.inputs['Roughness'].driver_remove('default_value')
    drive(water.inputs['Roughness'],'default_value',.032,.054)
    water.inputs['Coat Weight'].default_value=.93
    water.inputs['Coat Roughness'].default_value=.035
    water.inputs['Specular IOR Level'].default_value=.66
    glare=next(n for n in scene.compositing_node_group.nodes if n.type=='GLARE')
    glare.inputs['Strength'].default_value=.21
    glare.inputs['Threshold'].default_value=1.08
    scene['wide_storm_light']=True
    return True


DISTRICT_STYLES = (
    ('District concrete',.72,.05),('District glazing',.31,.27),('District windows',.45,.02),
)


def district_material(name,roughness,metal,*,native):
    mat=material(name,roughness,metal,False)
    tree=mat.node_tree
    nodes,links=tree.nodes,tree.links
    surface=nodes.get('Principled BSDF')
    color=next(n for n in nodes if n.type=='VERTEX_COLOR').outputs['Color']
    if name=='District windows':
        links.new(color,surface.inputs['Emission Color'])
        surface.inputs['Emission Strength'].default_value=.46
    if not native:
        return mat
    if name!='District windows':
        cool=nodes.new('ShaderNodeMixRGB')
        cool.blend_type='MULTIPLY'
        cool.inputs[0].default_value=1.
        cool.inputs[2].default_value=(.56,.73,.88,1.)
        links.new(color,cool.inputs[1])
        links.new(cool.outputs[0],surface.inputs['Base Color'])
    surface.inputs['Coat Weight'].default_value=.43 if name=='District glazing' else .07
    surface.inputs['Coat Roughness'].default_value=.32
    math,_=motion_fields(tree)
    world=nodes.new('ShaderNodeNewGeometry').outputs['Position']
    coordinates=nodes.new('ShaderNodeSeparateXYZ')
    links.new(world,coordinates.inputs[0])
    x,y,z=coordinates.outputs
    distance=nodes.new('ShaderNodeCameraData').outputs['View Distance']
    def transition(socket,low,high):
        ramp=nodes.new('ShaderNodeMapRange')
        ramp.interpolation_type='SMOOTHSTEP'
        ramp.inputs['From Min'].default_value=low
        ramp.inputs['From Max'].default_value=high
        links.new(socket,ramp.inputs['Value'])
        return ramp.outputs[0]
    drift=math('MULTIPLY',8.,math('SINE',math('ADD',math('MULTIPLY',x,.19),math('MULTIPLY',y,.068))))
    height=math('ADD',z,drift)
    cloud=transition(height,-1.,26.)
    # Same grading as the realtime district: about 20% haze on the nearest blocks, 70% on the
    # skyline, thicker toward the street. Towers stay solid; nothing turns transparent.
    far=transition(distance,12.,95.)
    street=math('SUBTRACT',1.,transition(z,-22.,-2.))
    fog=math('ADD',math('ADD',.2,math('MULTIPLY',.5,far)),math('ADD',math('MULTIPLY',.18,street),
             math('MULTIPLY',.1,math('MULTIPLY',cloud,far))))
    fog=math('MINIMUM',.82,fog)
    if name=='District windows':
        # Amber 3000K rooms that stay visible through the haze.
        surface.inputs['Emission Color'].default_value=(1.,.50,.13,1.)
        surface.inputs['Emission Strength'].default_value=5.
        surface.inputs['Base Color'].default_value=(.05,.03,.02,1.)
        for link in list(surface.inputs['Emission Color'].links)+list(surface.inputs['Base Color'].links):
            links.remove(link)
        fog=math('MULTIPLY',fog,.45)
    haze=nodes.new('ShaderNodeEmission')
    tint_node=nodes.new('ShaderNodeMixRGB')
    tint_node.inputs[1].default_value=(.070,.131,.187,1.)
    tint_node.inputs[2].default_value=(.196,.267,.334,1.)
    links.new(cloud,tint_node.inputs[0])
    links.new(tint_node.outputs[0],haze.inputs['Color'])
    mix=nodes.new('ShaderNodeMixShader')
    links.new(fog,mix.inputs[0])
    links.new(surface.outputs[0],mix.inputs[1])
    links.new(haze.outputs[0],mix.inputs[2])
    links.new(mix.outputs[0],nodes['Material Output'].inputs[0])
    if name!='District windows':
        # The spill from the opening catches a single stack of facades.
        at=nodes.new('ShaderNodeVectorMath')
        at.operation='DISTANCE'
        at.inputs[1].default_value=(4.1,24.4,3.)
        links.new(world,at.inputs[0])
        pool=math('MAXIMUM',0.,math('SUBTRACT',1.,math('MULTIPLY',at.outputs['Value'],.109)))
        stripe=math('SINE',math('ADD',math('MULTIPLY',x,.71),math('MULTIPLY',y,.35)))
        strength=math('MULTIPLY',pool,math('ADD',.104,math('MULTIPLY',stripe,.025)))
        sunlit=nodes.new('ShaderNodeValue')
        drive(sunlit.outputs[0],'default_value',1.,0.)   # no warm spill once it rains
        surface.inputs['Emission Color'].default_value=(1.,.67,.34,1.)
        links.new(math('MULTIPLY',strength,sunlit.outputs[0]),surface.inputs['Emission Strength'])
    return mat


def district_pane(mesh, edge, along, z, width, height, color, size=1.):
    """A window panel on one of the four facade planes."""
    a,b=along-width/2,along+width/2
    bottom,top=z-height/2,z+height/2
    n=edge%2
    face=[((p if n else size),(size if n else p),h) for p,h in ((a,bottom),(b,bottom),(b,top),(a,top))]
    if edge>=2:
        face=[((-x if not n else x),(-y if n else y),h) for x,y,h in face]
    if edge in (1,2):
        face.reverse()
    mesh.face(face,color)


def district_midrise(style,mats,rng):
    concrete,windows,lit=Mesh(),Mesh(),Mesh()
    rooms=random.Random(4407+style)  # extra lit rooms, off the layout's random sequence
    skin=(('626e71','2c414d'),('686963','344954'),('485f65','2d4651'),('788080','475b65'))
    stone,glass=map(tint,skin[style])
    floors=5+style
    height=2.6*floors
    concrete.box((0,0,height/2),(8.8,8.6,height),stone)
    concrete.box((0,0,height+.14),(8.95,8.75,.28),shade(stone,1.12))
    # A set-back stair head, small AC banks, rail caps and a tank on the roof.
    concrete.box((2.43,2.1,height+.99),(1.8,2.1,1.46),shade(stone,.78))
    concrete.box((2.43,2.1,height+1.76),(1.94,2.27,.11),shade(stone,.98))
    for side in (-1,1):
        # Door lintels and dark louvres on the exposed faces of the stair head.
        x=2.43+side*.909
        y=2.1+side*1.059
        concrete.box((x,1.75,height+.92),(.036,.50,.96),tint('475960'))
        concrete.box((2.25,y,height+1.13),(.76,.040,.43),tint('37464d'))
        for row in range(4):
            concrete.box((2.25,y+side*.026,height+.995+row*.085),(.69,.035,.032),tint('667781'))
    for px,py in ((0.,3.46),(-2.45,-.37)):
        concrete.box((px,py,height+.34),(.91,.65,.42),shade(stone,1.09))
        concrete.box((px,py-.353,height+.34),(.66,.041,.24),tint('536168'))
    for y in (-4.27,4.27):
        concrete.box((0,y,height+.29),(8.86,.14,.25),shade(stone,.78))
    for p in (-2.9,-.7,1.1):
        concrete.box((p,-2.48,height+.45),(.84,.65,.54),tint('8a8f8a'))
        concrete.box((p,-2.82,height+.46),(.62,.05,.30),tint('54636a'))
    aerial=(-2.2,1.45,height+.22)
    concrete.tube([aerial,(aerial[0],aerial[1],height+2.32)],[.031,.025],shade(stone,.72),6)
    for z in (height+1.60,height+2.03):
        concrete.tube([(-2.78,1.45,z),(-1.62,1.45,z)],[.016,.016],shade(stone,.83),5)
    if style%2==0:
        concrete.tube([(-2,2,height+.31),(-2,2,height+1.4)],[.58,.58],tint('777a72'),10)
    concrete.box((2.3,-4.405,height-1.10),(2.25,.13,.46),tint('6d786d' if style==2 else '8e7973'))
    for edge in range(4):
        for row in range(floors):
            z=1.53+2.6*row
            if style in (1,3):
                district_pane(concrete,edge,0,z-.86,8.7,.11,shade(stone,1.04),4.436)
            for bay in range(7):
                x=-3.48+bay*1.16
                width=(.68,.56,.78,.66)[(bay+style)%4]
                # One consistent dark glass; the draw keeps the layout's random sequence.
                district_pane(windows,edge,x,z,width,.81,shade(glass,.9+.18*(rng.uniform(.63,1.19)-.63)),4.415)
                district_pane(concrete,edge,x,z-.43,width+.12,.045,shade(stone,1.22),4.44)
                warm=('bb9766','957b63','c6ad88')
                pick=rng.choice(warm) if rng.random()<.066 else None
                if pick or rooms.random()<.06:
                    district_pane(lit,edge,x,z,width*.72,.59,tint(pick or rooms.choice(warm)),4.427)
            if style in (0,3) and edge in (1,3):
                side=1 if edge==1 else -1
                for x in (-2.32,2.32):
                    concrete.box((x,side*4.51,z-.64),(1.15,.52,.12),shade(stone,1.12))
                    concrete.box((x,side*4.77,z-.37),(1.15,.042,.42),shade(stone,.68))
                    if row%2==0:
                        concrete.box((x+.67,side*4.42,z-.54),(.39,.28,.28),tint('849497'))
    return [m.data(f'District midrise {style} {k}',mat) for k,(m,mat) in enumerate(zip((concrete,windows,lit),mats))]


def district_tower(coll,mats,rng):
    concrete,glass,lamps=Mesh(),Mesh(),Mesh()
    rooms=random.Random(5521)
    height=73.
    concrete.box((0,0,height/2),(11.96,11.96,height),tint('182b36'))
    concrete.box((0,0,height+.32),(12.27,12.27,.65),tint('425661'))
    concrete.box((0,1,height+1.52),(6.1,6.2,2.5),tint('566975'))
    for edge in range(4):
        for i in range(10):
            x=-5.38+i*1.20
            district_pane(concrete,edge,x,height*.5,.063,height,tint('637986'),6.04)
        for floor in range(25):
            z=1.5+2.89*floor
            district_pane(concrete,edge,0,z-1.22,11.98,.082,tint('52616b'),6.03)
            for bay in range(10):
                x=-5.38+bay*1.2
                shade_color=shade(tint(('314752','2b404e','3a525f','3b5665')[edge]),.95+.15*(rng.uniform(.80,1.15)-.8))
                district_pane(glass,edge,x,z,1.08,2.24,shade_color,6.016)
                if rng.random()<.043 or rooms.random()<.035:
                    district_pane(lamps,edge,x,z,.74,.72,tint('af956b'),6.027)
    for k,(mesh,mat) in enumerate(zip((concrete,glass,lamps),mats)):
        obj(coll,f'District Rain Glass tower {k}',mesh.data(f'Rain Glass tower {k}',mat),(22.5,34.5,-29),-.19)


def district_library(coll,mats):
    path=HERE.parents[1]/'We will be okay - Building library.blend'
    slots={
        'Rainline apartments':[(-23,39,-27,1.15,.09)],
        'West Lantern office':[(-29,45,-31,.67,.19),(28,63,-31,.54,-.18)],
        'Yoyogi clock silhouette':[(-44,71,-31,.38,.23)],
    }
    with bpy.data.libraries.load(str(path)) as (inventory,added):
        names=[name for name in slots if name in inventory.collections]
        added.collections=names.copy()
    for name,source in zip(names,added.collections):
        for part in source.objects:
            if part.type!='MESH' or 'Fine detail' in part.name:
                continue
            mesh=part.data.copy()
            mesh.color_attributes['Surface tint'].name='Pigment'
            base=part.active_material.name.split('.')[0]
            mesh.materials[0]=mats[2 if base=='lamp' else 1 if base=='glass' else 0]
            for ix,(x,y,z,scale,angle) in enumerate(slots[name]):
                obj(coll,f'District library {name} {ix}',mesh,(x,y,z),angle,scale)


def terrace_tank(coll):
    steel,steel_detail=Mesh(1),Mesh(1)
    x,y=3.55,7.26
    dull,edges=tint('667879'),tint('859297')
    steel.tube([(x,y,.52),(x,y,1.55),(x,y,1.64),(x,y,1.71)],
               [.57,.57,.54,.26],dull,24)
    for z in (.55,.79,1.03,1.27,1.50):
        steel_detail.tube([(x,y,z),(x,y,z+.026)],[.582,.582],edges,24)
    for s in (-1,1):
        for t in (-1,1):
            a,b=x+s*.38,y+t*.36
            steel_detail.box((a,b,.27),(.12,.12,.54),tint('434d52'))
            steel_detail.box((a,b,.021),(.23,.24,.04),tint('6c7776'))
        a=x+s*.18
        steel_detail.tube([(a,y-.64,.021),(a,y-.64,1.72),(a,y-.47,1.81)],
                          [.025,.025,.024],tint('515b5e'),7)
    for i in range(7):
        z=.16+i*.226
        steel_detail.tube([(x-.18,y-.64,z),(x+.18,y-.64,z)],[.018,.018],edges,6)
    steel_detail.tube([(x+.32,y-.2,1.67),(x+.32,y-.2,1.81),(x+.53,y-.2,1.81),
                       (x+.64,y-.2,1.69),(x+.64,y-.2,.14)],[.041]*5,tint('5b686a'),9)
    iron=material('Tank steel',.56,.12,False)
    shader=iron.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Coat Weight'].default_value=.14
    shader.inputs['Coat Roughness'].default_value=.40
    obj(coll,'Rooftop water tank',steel.data('Pressed water tank',iron))
    obj(coll,'Tank harness, pipe and ladder',steel_detail.data('Tank steel fittings',iron))


def tank_atlas(directory):
    """Bleached painted steel, with runoff tied to the horizontal bands."""
    size=512
    row,u=np.mgrid[:size,:size].astype(np.float32)/size
    v=1.-row
    rng=np.random.default_rng(682)
    lattice=rng.random((128,128),dtype=np.float32)
    broad=sample(lattice,u*12,v*7,True)
    peeled=sample(lattice,u*49,v*36,True)
    grain=sample(lattice,u*94,v*108,True)
    rust=np.zeros_like(u)
    seam=np.zeros_like(u)
    for band in (.057,.247,.437,.628,.819,.97):
        seam=np.maximum(seam,np.exp(-((v-band)*93)**2))
        for _ in range(13):
            start=rng.random()
            d=(band-v)/rng.uniform(.035,.24)
            x=(u-start+.50-.009*d)%1.-.50
            trace=np.exp(-(x/rng.uniform(.0023,.012))**2)
            rust=np.maximum(rust,trace*smooth(d*13)*smooth((1.-d)*1.25)*rng.uniform(.45,1.))
    flake=smooth((.64*peeled+.36*broad+.24*rust-.73)*8.)
    base=smooth((.23-v+.11*(broad-.5))*5.)
    decay=np.clip(.80*rust+.43*flake+.17*seam,0.,1.)
    coat=np.array([126.,148.,142.])+((broad-.5)*12+(grain-.5)*5)[:,:,None]
    oxide=np.array([112.,65.,41.])+((broad-.5)*16+(grain-.5)*9)[:,:,None]
    rgb=(coat*(1.-decay[:,:,None])+oxide*decay[:,:,None])*(1.-.34*base[:,:,None])
    dents=.20*np.sin(TAU*(3*u+.21*v))+.16*sample(lattice,u*17,v*9,True)
    dy,dx=np.gradient(.61*dents-.19*seam-.22*flake+.044*grain)
    length=np.sqrt(1.+2.3**2*(dx*dx+dy*dy))
    relief=127.5+127.5*np.stack((-2.3*dx,2.3*dy,np.ones_like(dx)),axis=2)/length[:,:,None]
    return (packed_jpeg(directory,'Tank paint and rust runoff',rgb),
            packed_jpeg(directory,'Tank panel joins and dents',relief,True))


def wrap_tank(mesh, *, fittings=False):
    uv=mesh.uv_layers.active
    pigment=mesh.color_attributes['Pigment']
    rgba=np.ones((len(pigment.data),4),np.float32)
    rgba[:,:3]=(.82,.76,.70) if fittings else (.98,.99,.98)
    pigment.data.foreach_set('color_srgb',rgba.ravel())
    for face in mesh.polygons:
        points=[mesh.vertices[mesh.loops[i].vertex_index].co for i in face.loop_indices]
        angles=[(m.atan2(p.y-7.26,p.x-3.55)/TAU+.54)%1. for p in points]
        if max(angles)-min(angles)>.5:
            angles=[a+1. if a<.5 else a for a in angles]
        for index,point,u in zip(face.loop_indices,points,angles):
            v=point.z/1.86 if fittings else (point.z-.49)/1.26
            uv.data[index].uv=(u,np.clip(v,.01,.99))
        face.use_smooth=not fittings and abs(face.normal.z)<.67


def weather_tank(scene,directory):
    if scene.get('painted_tank_weathering'):
        return False
    body=scene.objects['Rooftop water tank']
    fittings=scene.objects['Tank harness, pipe and ladder']
    coll=body.users_collection[0]
    coat=material('Storm-aged tank paint',.49,.18)
    texture,normal=tank_atlas(directory)
    nodes=coat.node_tree.nodes
    nodes['Colour atlas'].image=texture
    nodes['Normal atlas'].image=normal
    surface=nodes.get('Principled BSDF')
    surface.inputs['Coat Weight'].default_value=.21
    surface.inputs['Coat Roughness'].default_value=.32
    for part in (body,fittings):
        part.data.materials[0]=coat
        wrap_tank(part.data,fittings=part==fittings)

    x,y=3.55,7.26
    hatch=Mesh()
    hatch.tube([(x,y,1.699),(x,y,1.742),(x,y,1.761)],[.251,.258,.236],tint('ccd4ca'),24)
    hatch.tube([(x-.10,y,1.767),(x-.10,y,1.81),(x+.092,y,1.81),(x+.092,y,1.766)],
               [.012]*4,tint('b9c5b9'),6)
    for z,count in ((.575,14),(1.522,14),(1.755,8)):
        radius=.583 if z<1.7 else .211
        for i in range(count):
            angle=TAU*i/count
            a,b=x+radius*m.cos(angle),y+radius*m.sin(angle)
            hatch.tube([(a,b,z-.007),(a,b,z+.010)],[.011,.010],tint('b4c1b3'),7)
    detail=obj(coll,'Water tank hatch and rivets',hatch.data('Tank hatch and riveted seams',coat))
    wrap_tank(detail.data,fittings=True)

    moss=Mesh()
    rng=random.Random(5438)
    for dx,dy in ((-.38,-.36),(-.38,.36),(.38,-.36),(.38,.36),(-.18,-.64),(.18,-.64),(.64,-.20)):
        for _ in range(12):
            a,b=x+dx+rng.uniform(-.10,.10),y+dy+rng.uniform(-.11,.11)
            scale=rng.uniform(.012,.046)
            ring=[(a+scale*m.cos(i*TAU/6),b+.8*scale*m.sin(i*TAU/6),.006) for i in range(6)]
            moss.face(ring,tint(rng.choice(('45513a','5b5b3f','4b6240','64533d'))),uv=[(.5,.5)]*6)
    obj(coll,'Water tank moss around the feet',moss.data('Damp tank footing growth',material('Tank footing moss',.94,atlas=False)))
    set_camera(coll,'tankClose',(2.58,5.35,1.42),(3.62,7.24,.94),24)
    scene['painted_tank_weathering']=True
    return True


def open_puddle_approach(scene):
    # Clear the low camera's approach to the separately named reflection puddle.
    for name,stride in (('Grass',10),('Weeds',8),('Foreground leaves',8),
                        ('Yellow flowers stems',8),('White flowers stems',8)):
        mesh=scene.objects[name].data
        plants=vertices(mesh).reshape(-1,stride,3)
        x,y,z=plants[:,0].T
        block=(abs(x-.50)<.44)&(y>.42)&(y<1.66)&(z>-.1)
        plants[block,:,2]-=1.8
        mesh.vertices.foreach_set('co',plants.ravel())
        mesh.update()
        if name.endswith(' stems'):
            heads=scene.objects[name.removesuffix(' stems')+' heads'].data
            petals=vertices(heads).reshape(-1,35,3)
            petals[block,:,2]-=1.8
            heads.vertices.foreach_set('co',petals.ravel())
            heads.update()


def build_district(scene):
    if scene.get('tokyo_rooftop_district')==7:
        return False
    upgrading=bool(scene.get('tokyo_rooftop_district'))
    if upgrading:
        old=bpy.data.collections['Tokyo below the roof']
        meshes={o.data for o in old.objects}
        for building in list(old.objects):
            bpy.data.objects.remove(building,do_unlink=True)
        bpy.data.collections.remove(old)
        for mesh in meshes:
            if not mesh.users:
                bpy.data.meshes.remove(mesh)
        for name,_,_ in DISTRICT_STYLES:
            old=bpy.data.materials.get(name)
            if old and not old.users:
                bpy.data.materials.remove(old)
    coll=collection('Tokyo below the roof')
    mats=[district_material(*spec,native=True) for spec in DISTRICT_STYLES]
    rng=random.Random(721)
    district_tower(coll,mats,rng)
    district_library(coll,mats)
    prototypes=[district_midrise(i,mats,rng) for i in range(4)]
    for i,mesh in enumerate(prototypes[3]):
        obj(coll,f'District foreground residential block {i}',mesh,(-13.5,27,-23.7),.20,(1.22,1.16,1.70))
    for i,mesh in enumerate(prototypes[2]):
        obj(coll,f'District near office block {i}',mesh,(12,28,-25),-.18,(1.14,1.04,1.33))
    excluded=[(22.5,34.5,12),(-13.5,27,10),(12,28,9),(-29,45,11),
              (-23,39,9),(28,63,8),(-44,71,9)]
    for j,y in enumerate((-16,-3,10,23,37,50,63,76)):
        for i,x in enumerate(range(-64,66,11)):
            px=x+rng.uniform(-1.1,1.1)
            py=y+rng.uniform(-1.5,1.5)
            if (-9<px<10 and py<18) or any(m.hypot(px-a,py-b)<r for a,b,r in excluded):
                continue
            style=rng.randrange(4)
            height=rng.uniform(.84,1.48) if y>19 else rng.uniform(.71,1.12)
            if x in (2,13) and j==3:
                height=1.62
            angle=rng.choice((-.08,.04,.17,m.pi/2))
            for k,mesh in enumerate(prototypes[style]):
                obj(coll,f'District grid {j}-{i}-{k}',mesh,(px,py,-25.6),angle,(1.,1.,height))
    far=Mesh()
    for layer in range(2):
        for i in range(35):
            angle=i*.18+layer*.088
            distance=71+layer*12
            x,y=distance*m.sin(angle),distance*m.cos(angle)
            height=rng.uniform(12.,31.)
            far.box((x,y,-25+height/2),(rng.uniform(4,7),rng.uniform(3,6),height),tint('869ea7'),angle*.41)
    obj(coll,'District distant roofline',far.data('District distant roofline',mats[0]))
    footprint=deck_outline(scene.objects['Roof slab'])
    host=Mesh()
    for a,b in zip(footprint,np.roll(footprint,-1,axis=0)):
        host.face(((a[0],a[1],-25.6),(b[0],b[1],-25.6),(b[0],b[1],-.05),(a[0],a[1],-.05)),tint('627078'))
    obj(coll,'District roof support',host.data('Concrete below the terrace',mats[0]))
    for building in coll.objects:
        building.visible_shadow=False
    if not scene.objects.get('Rooftop water tank'):
        terrace_tank(collection('Water tank and service ladder'))
    if not upgrading:
        open_puddle_approach(scene)
    scene['tokyo_rooftop_district']=7
    scene.frame_set(1)
    return True


def rgb_bytes(linear_rgb):
    c=np.clip(linear_rgb,0.,1.)
    return np.uint8(np.round(255*np.where(c<=.0031308,12.92*c,1.055*c**(1/2.4)-.055)))


def linked_instances(name,prototypes,roots,scales,rotations,coll,ultra_fraction=0):
    # Parent shared meshes together so Blender writes EXT_mesh_gpu_instancing.
    parent=obj(coll,name,None)
    for i,(root,size,angle) in enumerate(zip(roots,scales,rotations)):
        data=prototypes[i%len(prototypes)]
        scale=float(size) if np.ndim(size)==0 else tuple(map(float,size))
        instance=obj(coll,name,data,root,float(angle),scale,parent)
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
        for idx in rng.choice(ids,20):
            stem=a[idx]-roots[idx]
            stem[:,2]/=max(.06,height[idx])
            stem[:,:2]/=.28+.48*height[idx]
            width=(stem[1::2]-stem[::2])*.48
            stem[1::2]+=width
            stem[::2]-=width
            stem+=np.array([*rng.uniform(-.19,.19,2),0])
            color=rgb_bytes(c[idx])
            for lo,hi in ((0,4),(4,8)):
                inds=[lo,lo+1,hi+1,hi]
                if hi==8:
                    inds=[lo,lo+1,hi]
                g.face(stem[inds],None,colors=color[inds].tolist())
        prototypes.append(g.data(f'Meadow tuft {j}',mat))
    idx=rng.choice(ids,len(ids)//33,replace=False)
    spread=.28+.48*height[idx]
    scales=np.column_stack((spread,spread,height[idx]))
    linked_instances('Bentgrass',prototypes,roots[idx],scales,rng.uniform(0,TAU,len(idx)),coll,.43)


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
    if kind=='ground':
        for layer in list(mesh.uv_layers):
            mesh.uv_layers.remove(layer)
    elif mesh.uv_layers:
        return
    uv=mesh.uv_layers.new(name='Surface atlas')
    pts=vertices(mesh)
    col=mesh.color_attributes.get('Pigment')
    if col is not None and (kind=='ground' or col.domain!='POINT'):
        mesh.color_attributes.remove(col)
        col=None
    # The deck's tint is white; skip the stream so its many joint vertices stay light.
    col=col or (None if kind=='ground' else mesh.color_attributes.new('Pigment','BYTE_COLOR','POINT'))
    tint_rgb=np.ones((len(pts),4),np.float32)
    if kind=='iron':
        rust=(np.sin(pts[:,0]*19+pts[:,2]*13+pts[:,1]*7)*.5+.5)
        tint_rgb[:,:3]=np.column_stack((.31+.24*rust,.30+.055*rust,.28-.075*rust))
    elif kind=='wall':
        tint_rgb[:,:3]=(.67,.66,.60)
    if col:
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
        ('ground','Canopy lightmap',.90,0),('wall','Cast concrete',.85,.02),
        ('Torii stone','Torii stone',.77,0),('Torii moss','Torii moss',.94,0),
        ('Torii copper rain cap','Torii copper rain cap',.74,.16),('Shrine cedar','Shrine cedar',.68,0))}
    for name,coat in (('Torii copper rain cap',.061),('Shrine cedar',.08)):
        surface=mats[name].node_tree.nodes.get('Principled BSDF')
        surface.inputs['Coat Weight'].default_value=coat
        surface.inputs['Coat Roughness'].default_value=.52
    mats['Torii copper rain cap'].node_tree.nodes.get('Principled BSDF').inputs['Specular IOR Level'].default_value=.22
    for n in ('lowWide','highWide','flowers','toriiClose'):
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
    plants={'Grass','Weeds','Foreground leaves','Shrubs and ivy','Cloud shadows','Rain streaks','Suspended moisture',
            'Storm closed cover'}
    shared={}
    parent=obj(coll,'Linked hero plants',None)
    district_parent=obj(coll,'District instanced blocks',None)
    district_mats={spec[0]:district_material(*spec,native=False) for spec in DISTRICT_STYLES}
    sky_material = bpy.data.materials['Painted sky'].copy()
    sky_material.name = 'Painted sky still'
    sky_image = next(n for n in sky_material.node_tree.nodes if n.type == 'TEX_IMAGE')
    for link in list(sky_image.inputs['Vector'].links):
        sky_material.node_tree.links.remove(link)
    fog_bank=bpy.data.materials.new('Storm bank alpha')
    fog_bank.use_nodes=True
    nodes=fog_bank.node_tree.nodes
    pigment=nodes.new('ShaderNodeVertexColor')
    pigment.layer_name='Shelf pigment'
    fog_bank.node_tree.links.new(pigment.outputs['Color'],nodes.get('Principled BSDF').inputs['Base Color'])
    fog_bank.node_tree.links.new(pigment.outputs['Alpha'],nodes.get('Principled BSDF').inputs['Alpha'])
    aperture=bpy.data.materials.new('Storm aperture alpha')
    aperture.use_nodes=True
    nodes=aperture.node_tree.nodes
    alpha=nodes.new('ShaderNodeVertexColor')
    alpha.layer_name='Cloud rim opacity'
    map_node=nodes.new('ShaderNodeTexImage')
    map_node.image=next(n.image for n in bpy.data.materials['Storm cloud cover'].node_tree.nodes if n.type=='TEX_IMAGE')
    surface=nodes.get('Principled BSDF')
    # Keep vertex color and opacity on the same glTF color stream, with the
    # panorama in a separate emissive slot so the exported alpha survives.
    aperture.node_tree.links.new(alpha.outputs['Color'],surface.inputs['Base Color'])
    aperture.node_tree.links.new(alpha.outputs['Alpha'],surface.inputs['Alpha'])
    aperture.node_tree.links.new(map_node.outputs[0],surface.inputs['Emission Color'])
    surface.inputs['Emission Strength'].default_value=1.
    anchor=obj(coll,'ToriiReflectionAnchor',None,TORII_CENTER,TORII_ANGLE)
    anchor.empty_display_size=.12
    for o in native:
        if o.type not in {'MESH','CURVE'} or o.name in plants or o.name.startswith(('Sun shaft','Yellow flowers','White flowers')):
            continue
        if o.name in ('Painted sky','Southern sky'):
            mesh=o.data.copy()
            mesh.materials[0] = sky_material
        elif o.name=='Storm shelf banks':
            mesh=o.data.copy()
            mesh.materials[0]=fog_bank
        elif o.name=='Storm aperture billows':
            mesh=o.data.copy()
            mesh.materials[0]=aperture
        elif o.data in shared:
            mesh=shared[o.data]
        else:
            if o.type=='CURVE':
                mesh=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
            else:
                mesh=o.data.copy()
            mat=o.active_material
            if o.name=='Roof slab' or mat and mat.name in ('Rusted iron','Scupper iron','Weathered concrete'):
                kind='ground' if o.name=='Roof slab' else ('iron' if mat.name in ('Rusted iron','Scupper iron') else 'wall')
                # Added scupper already has its own iron UVs and vertex pigment.
                uv_mesh(mesh,kind)
                mesh.materials.clear()
                mesh.materials.append(mats[kind])
            elif mat and mat.name in mats:
                mesh.materials[0]=mats[mat.name]
            elif mat and mat.name.partition('.')[0] in district_mats:
                mesh.materials[0]=district_mats[mat.name.partition('.')[0]]
            shared[o.data]=mesh
        district=o.name.startswith('District ')
        name=o.name if district else 'web '+o.name
        host=district_parent if district else parent if o.name.startswith(('Buttercup','Lady fern')) else None
        copy=obj(coll,name,mesh,parent=host)
        copy.matrix_world=o.matrix_world.copy()
    return scene,mats


def export(directory,paving_height,paving_roughness):
    source=bpy.context.scene
    sun,rain=bake_canopy(directory)
    scene,mats=runtime_scene(source)
    paving=mats['ground'].node_tree
    roughness=paving.nodes.new('ShaderNodeTexImage')
    paving.links.new(roughness.outputs['Color'],paving.nodes.get('Principled BSDF').inputs['Roughness'])
    (HERE/'3d').mkdir(exist_ok=True)
    # Standard: plain recessed joints. Ultra: worn arrises, finest near the two low paving presets,
    # sized to stay under the 9 MiB part size so the hosted Ultra GLB loads whole.
    slab=source.objects['Roof slab']
    eyes=[tuple(source.objects[n].location[:2]) for n in ('lowWide','toriiClose')]
    decks={1024:web_deck(slab,mats['ground'],100.),4096:web_deck(slab,mats['ground'],.07,eyes)}
    web_slab=scene.objects['web Roof slab']
    for size,suffix in ((1024,''),(4096,'-ultra')):
        web_slab.data=decks[size]
        color,normal,gloss=bake_atlas(directory,size,(sun,rain),paving_height,paving_roughness)
        roughness.image=gloss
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
    parser.add_argument('--tank-still',type=Path)
    parser.add_argument('--city-still',type=Path)
    parser.add_argument('--rain-stills',type=Path,help='render lowWide and highWide in full rain into DIRECTORY')
    parser.add_argument('--proof',type=Path)
    parser.add_argument('--slab-test',type=Path,help='render the one-slab seam check and stop without saving')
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
        polished = polish_opening(bpy.context.scene, directory)
        simple_gate = simplify_torii(bpy.context.scene)
        simple_gate = classic_torii(bpy.context.scene) or simple_gate
        storm = prepare_storm(bpy.context.scene, directory)
        grass = thin_grass(bpy.context.scene)
        pavement = wet_pavement(bpy.context.scene)
        finish = finish_wet_paving(bpy.context.scene)
        seams = recessed_seams(bpy.context.scene)
        paving_height,paving_roughness,aged = weathered_floor(bpy.context.scene,directory)
        grate = dark_scupper(bpy.context.scene)
        district = build_district(bpy.context.scene)
        tank = weather_tank(bpy.context.scene,directory)
        lit = polish_storm_light(bpy.context.scene)
        lit = closed_storm_cover(bpy.context.scene) or lit
        lit = rain_exposure(bpy.context.scene) or lit
        if args.slab_test:
            slab_preview(args.slab_test)
            return
        if args.proof:
            gpu()
            still('lowWide',args.proof,960,10)
            return
        if args.base or native_updated or polished or simple_gate or storm or grass or pavement or finish or seams or aged or grate or district or tank or lit:
            bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE),compress=True)
        if args.stills:
            gpu()
            args.stills.mkdir(parents=True,exist_ok=True)
            for cam,rain in [('lowWide',0),('highWide',0),('toriiClose',0)]:
                still(cam,args.stills/(cam+'.png'),1920,32,rain)
        if args.tank_still:
            gpu()
            still('tankClose',args.tank_still,1920,32)
        if args.city_still:
            gpu()
            still('lowWide',args.city_still,1600,26)
        if args.rain_stills:
            gpu()
            args.rain_stills.mkdir(parents=True,exist_ok=True)
            for cam in ('lowWide','highWide'):
                still(cam,args.rain_stills/f'Rooftop - Rain Cycles {cam}.png',1920,32,1)
        if not args.native_only:
            export(directory,paving_height,paving_roughness)


if __name__=='__main__':
    main()
