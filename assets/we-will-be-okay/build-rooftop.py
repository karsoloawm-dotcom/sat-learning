"""Blender 5.3: blender -b --python-exit-code 1 --python assets/we-will-be-okay/build-rooftop.py

Metres, Z up, north along +Y. All geometry, pigmentation and skies are generated here.
The GLBs embed their textures; the native scene keeps linked copies of each plant.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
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


def bake_atlas(directory, size):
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
    return (packed_jpeg(directory, f"Rooftop pigments {size}", color),
            packed_jpeg(directory, f"Rooftop relief {size}", normal, True))


def paint_sky(directory, width=3072):
    """Integrate a sun-shadowed cloud deck into a cylindrical sky painting.

    Successive slices receive the light transmitted by higher slices. Looking
    obliquely through those same densities gives the heavy, layered cloud undersides.
    """
    side, span, steps = 768, 21., 34
    h = width//2
    rng = np.random.default_rng(854)
    y, x = (np.mgrid[:side, :side].astype(np.float32)/side-.5)*span
    az = ((np.arange(width, dtype=np.float32)+.5)/width-.5)*TAU
    el = (.5-(np.arange(h, dtype=np.float32)+.5)/h)*m.pi
    dz = np.sin(el)[:, None]
    dx, dy = np.cos(el)[:, None]*np.sin(az), np.cos(el)[:, None]*np.cos(az)
    # Camera looks north. The light wells through the cloud deck just east of north.
    light = np.array([.09, .921, .379])
    distance = np.sqrt(np.maximum(0, 2-2*(dx*light[0]+dy*light[1]+dz*light[2])))
    sky = np.array([37, 115, 181]) + smooth((.72-dz)/.83)[:, :, None]*np.array([56, 51, 22])
    sky = sky + (np.exp(-distance**2/.024)*.44)[:, :, None]*np.array([39, 26, 14])
    # A periodic volume is sampled over a plane at each altitude. Perspective
    # compresses its far field into smaller cloud banks near the horizon.
    lattices = [rng.random((32, 80, 80), dtype=np.float32) for _ in range(6)]
    scales = (.86, 1.77, 3.6, 7.3, 14.6, 29.4)
    warp = sample(lattices[0][0], x*.34+23, y*.34+17, True)
    px = x + 1.2*warp
    py = y + .65*sample(lattices[1][0], x*.48, y*.48, True)
    sunlight = np.ones_like(x)
    dz_step = 1.28 / steps
    light_shift = (round(dz_step*1.1*side/span), round(dz_step*.35*side/span))
    # Bake only the hemisphere above the skyline.
    rows = int(np.count_nonzero(el > 0))
    vz = np.maximum(dz[:rows], .045)
    cloud = sky[:rows].copy()
    for step in reversed(range(steps)):
        z = .91 + dz_step*step
        fbm = np.zeros_like(x)
        for octave, (lattice, scale) in enumerate(zip(lattices, scales)):
            k = z*scale*1.25+8
            a = sample(lattice[int(k) % 32], px*scale+17, py*scale+23, True)
            b = sample(lattice[(int(k)+1) % 32], px*scale+17, py*scale+23, True)
            fbm += (.60**octave) * (a+(b-a)*smooth(k % 1)-.5)
        ray_length = np.sqrt(x*x+y*y+z*z)
        angle = np.sqrt(np.maximum(0, 2-2*(x*light[0]+y*light[1]+z*light[2])/ray_length))
        iris = smooth((angle-.126 + .155*fbm + .022*np.sin(x*8+y*4))/.15)
        mid = m.sin(m.pi*(step+.5)/steps)
        density = np.maximum(0, fbm+.57*mid**.73-.40)*iris
        sunlight = np.roll(sunlight, light_shift, axis=(0, 1))
        direct = sunlight*np.exp(-density*.28)
        sunlight *= np.exp(-density*.19)
        u, v = (dx[:rows]*z/vz/span+.5)*side, (dy[:rows]*z/vz/span+.5)*side
        absorb = 1-np.exp(-.66*sample(density, u, v)/vz)
        illum = sample(direct, u, v)
        silver = np.exp(-distance[:rows]**2/.35)
        for c, (shade, diffuse, warm) in enumerate(zip((35, 54, 77), (187, 178, 160), (28, 23, 14))):
            light_value = shade + diffuse*illum**1.15 + warm*silver*illum
            cloud[:, :, c] += absorb*(light_value-cloud[:, :, c])
    # Smaller surface billows pick up diffuse skylight even under optically thick
    # banks. Paint this relief in perspective to keep the distant brush scale fine.
    u, v = dx[:rows]/(vz+.18)*4.1, dy[:rows]/(vz+.18)*4.1
    detail = lattices[2][5]
    u = u + 1.35*sample(detail, u*.8+27, v*.8, True)
    v = v + 1.10*sample(detail, u*.72, v*.72+18, True)
    relief = np.zeros_like(u)
    for j in range(6):
        frequency = 1.6*2.06**j
        grain = sample(lattices[j][3], u*frequency+21, v*frequency+35, True)
        relief += .57**j*(grain-.5)
    mask = smooth((distance[:rows]-.116+.034*relief)/.14)
    soft_light = (31*relief + 12*np.tanh(-8*np.gradient(relief,axis=0))) * mask
    cloud += soft_light[:, :, None]*np.array([1.02,1.0,.89])
    haze = smooth((.18-dz[:rows])/.18)*.88
    sky[:rows] = cloud*(1-haze[:, :, None]) + np.array([143, 164, 175])*haze[:, :, None]
    sky[rows:] = np.array([140, 162, 174])
    return packed_jpeg(directory, "A clearing over the city", sky)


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


GRASS = list(map(tint, ("657d38","809645","9ca850","527947","49663a","b2a766","91a658")))
FERN = list(map(tint, ("517e51","739b54","8ea657","648b46","488368")))


def grasses(kind):
    g = Mesh(2)
    for i in range(26):
        a = R.uniform(0,TAU)
        p = V((R.uniform(-.11,.11), R.uniform(-.11,.11), 0))
        length = R.uniform(.08,.27)
        height = R.uniform(.12,.36)*(1.24 if kind==1 else 1)
        blade(g, p, (m.cos(a)*length,m.sin(a)*length,height), R.uniform(.005,.014),
              R.choice(GRASS), height*.28)
    if kind == 1:
        for j in range(3):
            top = V((.11*j-.07,.09*j,.37+j*.04))
            g.tube([(0,0,0),top], [.005,.002], tint("9c9956"), 3)
            for k in range(6):
                a = k*2.4
                blade(g, top*(.72+k*.048), (.037*m.cos(a),.037*m.sin(a),.066),
                      .007, tint("cfbb79"), .006)
    return g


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


def ivy():
    g = Mesh(2)
    for i in range(6):
        a = i*2.39
        root = V((.038*m.cos(a),.038*m.sin(a),.038*i))
        delta = V((.09*m.cos(a),.09*m.sin(a),-.09))
        blade(g, root, delta, .047, R.choice(FERN), .025, True)
    return g


def path_x(y):
    return -.43 + .20*y + .62*m.sin(y*.91)


def undergrowth(x, y):
    edge = min(5.36-abs(x), 4.77-abs(y))
    path = abs(x-path_x(y))
    island = .48+.24*m.sin(1.58*x+y*.92)+.22*m.sin(2.55*y-.8*x)+.10*m.cos(4*x+y)
    return min(1,max(0, max(island,.92-max(0,edge)*.25) * min(1,max(0,(path-.38)*1.32))))


def roof_surface(mats):
    coll = collection("01  |  Slab and drainage")
    g = Mesh()
    g.box((0,0,-.42),(11,9.8,.80),tint("706f66"))
    g.box((0,0,-10.90),(10.74,9.56,20.26),tint("a09a8d"))
    for storey in range(6):
        z = -2.45-storey*3.05
        for side in (-1,1):
            for j in range(6):
                x = -4.37+j*1.75
                g.box((x,side*4.79,z),(1.21,.05,1.28),tint("657677"))
                g.box((x,side*4.84,z-.63),(1.34,.18,.08),tint("8a897c"))
                g.box((x,side*4.83,z),(.042,.028,1.25),tint("8d958e"))
            for j in range(4):
                g.box((side*5.38,-3.48+j*2.26,z),(.04,1.48,1.25),tint("6c7b7b"))
    # Continuous vertex pigmentation under the separate grass clumps, with pitched
    # panel UVs for concrete aggregate. A foot-worn path snakes between both drains.
    nx, ny, sub = 8, 7, 7
    for iy in range(ny*sub):
        for ix in range(nx*sub):
            pts, uv, colors = [], [], []
            for a,b in ((0,0),(1,0),(1,1),(0,1)):
                x = -5.5+11*(ix+a)/(nx*sub)
                y = -4.9+9.8*(iy+b)/(ny*sub)
                c = min(1,undergrowth(x,y)*1.25)
                mottling = .97+.042*m.sin(x*13.5+y*4.5)+.035*m.cos(x*5.7-y*8)
                colors.append(shade(tuple((1-c)*v+c*w for v,w in zip((156,149,132),(74,91,52))), mottling))
                pts.append((x,y,0))
                uv.append(((ix%sub+a)/sub,(iy%sub+b)/sub))
            g.face(pts,None,uv,colors)
    for x in (-5.43,5.43):
        g.box((x,0,.055),(.14,9.8,.14),tint("878579"))
    for y in (-4.83,4.83):
        g.box((0,y,.055),(10.8,.14,.14),tint("878579"))
    obj(coll,"Weathered roof and moss",g.data("Cast concrete",mats["slab"]))
    g = Mesh(1)
    for x,y in ((-.54,-3.15),(.43,2.84)):
        g.box((x,y,.008),(.44,.49,.016),tint("444e49"))
        g.box((x,y,.018),(.36,.42,.009),tint("232c2b"))
        for j in range(8):
            g.box((x,y-.188+.053*j,.028),(.36,.019,.024),tint("78664c"))
        for a in (-1,1):
            for b in (-1,1):
                g.box((x+.197*a,y+.224*b,.022),(.014,.014,.01),tint("bf9d71"))
    obj(coll,"Two grated scuppers",g.data("Cast iron drains",mats["iron"]))
    cracks = Mesh()
    for i in range(34):
        p = V((R.uniform(-5,5),R.uniform(-4.4,4.4),.004))
        theta, width = R.uniform(0,TAU), R.uniform(.003,.011)
        for j in range(R.randint(5,17)):
            theta += R.uniform(-.58,.58)
            q = p+V((m.cos(theta),m.sin(theta),0))*R.uniform(.055,.18)
            if abs(q.x)>5.38 or abs(q.y)>4.76:
                break
            w = V((-m.sin(theta)*width,m.cos(theta)*width,0))
            cracks.face((p-w,p+w,q+w*.60,q-w*.60), tint("494941"))
            if j in (3,7):
                cracks.face((q-w,q+w,q+.14*V((m.cos(theta+1),m.sin(theta+1),0))),tint("5b5a4d"))
            p = q
            width *= .95
    obj(coll,"Frost cracks",cracks.data("Tapering fissures",mats["flat"]))
    water = Mesh()
    for x,y,rx,ry in ((-.45,-1.82,.62,1.04),(.37,.72,.49,.74),(-2.6,2,.45,.31),(1.5,-3.48,.48,.17),(-.6,-3.48,.31,.36)):
        ring = []
        for j in range(58):
            a = TAU*j/58
            scallop = 1+.11*m.sin(a*3+1.5)+.065*m.sin(a*7+.2)+.047*m.cos(a*11)
            ring.append((x+rx*m.cos(a)*scallop,y+ry*m.sin(a)*scallop,.011))
        for j,p in enumerate(ring):
            water.face(((x,y,.011),p,ring[(j+1)%len(ring)]),tint("728880"))
    obj(coll,"Standing water",water.data("Rain catchments",mats["water"]))


def balustrade(mats):
    coll = collection("02  |  Wrought iron and vine runners")
    group = obj(coll,"Repeated staves",None)
    rods = []
    for k in range(5):
        g = Mesh(1)
        bend = (0,0,.06,-.12,.17)[k]
        h = (.99,.99,.99,.96,.68)[k]
        g.tube([(0,0,0),(0,0,h*.27),(bend*.7,.012*k,h*.64),(bend,0,h)],
               [.013,.014,.012,.012],R.choice(IRON),6,True)
        rods.append(g.data(f"Forged stave {k+1}",mats["iron"]))
    frame, vine = Mesh(1), Mesh(2)
    leaves = ivy().data("Heartleaf spray",mats["plant"])
    vines = obj(coll,"Linked climbing ivy",None)
    corners = [(-5.38,-4.79),(5.38,-4.79),(5.38,4.79),(-5.38,4.79)]
    for edge,xy in enumerate(corners):
        a = V((*xy,.125))
        b = V((*corners[(edge+1)%4],.125))
        d = (b-a).normalized()
        out = V((d.y,-d.x,0))
        # Two storm-damaged bays on the north rim leave a view through to the city.
        bays = 6
        for bay in range(bays):
            p, q = a.lerp(b,bay/bays), a.lerp(b,(bay+1)/bays)
            damaged = edge==2 and bay in (2,3)
            h = 1.13
            frame.box(p+V((0,0,.014)),(.13,.13,.028),tint("705f49"))
            frame.tube([p,p+V((0,0,.24)),p+V((0,0,h))],[.026,.025,.025],R.choice(IRON),8,True)
            z = V((0,0,h))
            if damaged:
                for base,direction in ((p,1),(q,-1)):
                    reach, drop = ((.27,.87) if direction==1 else (.48,.63)) if bay==2 else ((.54,.95) if direction==1 else (.19,.79))
                    end = base+d*(q-p).length*reach*direction
                    frame.tube([base+z,end+z*(.5+.5*drop)+out*.07,end+d*.13*direction+z*drop+out*.19],
                               [.026,.026,.022],R.choice(IRON),7,True)
            else:
                frame.tube([p+z,p.lerp(q,.45)+z+out*.013,q+z],[.026,.026,.026],R.choice(IRON),8,True)
            frame.tube([p+z*.10,q+z*.10],[.019,.019],R.choice(IRON),6,True)
            for j in range(1,8):
                k = R.choices(range(4),weights=(6,5,2,1))[0]
                if damaged:
                    k = 4 if 2<=j<=6 else 3
                    if j==4:
                        continue
                obj(coll,"Stave",rods[k],p.lerp(q,j/8)+z*.12,
                    m.atan2(d.y,d.x),parent=group)
            if (edge+bay)%3!=1 or edge==1:
                for lane in range(2):
                    start = p.lerp(q,R.uniform(.10,.85))
                    path = []
                    for j in range(21):
                        t = j/20
                        point = start+d*(.42*m.sin(t*3+lane)+.085*m.sin(t*15)) + out*.042*m.cos(t*16)
                        point.z = .08 + h*t + .035*m.sin(t*12)
                        path.append(point)
                        if j%2==0:
                            obj(coll,"Ivy at rail",leaves,point-V((0,0,.05)),R.uniform(0,TAU),
                                R.uniform(.70,1.24),vines)
                    vine.tube(path,[.009*(1-.64*j/20) for j in range(21)],tint("616c41"),4)
    obj(coll,"Lintels, pivots and broken bays",frame.data("Rust-bloom ironwork",mats["iron"]))
    obj(coll,"Climbing stems",vine.data("Ivy leaders",mats["plant"]))


def plant(mats):
    coll = collection("03  |  Volunteer planting")
    group = obj(coll,"Understorey",None)
    species = [g.data(n,mats["plant"]) for n,g in (
        ("Meadow sedge",grasses(0)),("Seeded bentgrass",grasses(1)),("Lady fern",fern()),
        ("Five-petal cinquefoil",flowers(0)),("Golden windflower",flowers(1)))]
    # Cluster species by habitat. The upgrade fills the gaps with small ground shoots.
    for i in range(2550):
        x, y = R.uniform(-5.34,5.34), R.uniform(-4.74,4.74)
        density = undergrowth(x,y)
        if R.random() > density:
            continue
        patch = m.sin(x*2.18-y*.63)+m.cos(y*2.12+x*.84)
        r = R.random()
        if r < .075 and patch < .55:
            k = 2
        elif r < .24 and patch > .15:
            k = R.choice((3,4))
        else:
            k = int(R.random()<.26)
        size = R.uniform(.56,1.29)*(.73+.43*density)
        extra = (i%4==3)
        o = obj(coll,species[k].name,species[k],(x,y,.004),R.uniform(0,TAU),size*(.70 if extra else 1),group)
        o["ultra_detail"] = extra
    # A protected flowering bank at the east rail gives the close lens a clear subject.
    for j in range(14):
        x, y = 4.69+R.uniform(-.4,.45), 1.68+R.uniform(-.46,.7)
        k = 2 if j<3 else 3+j%2
        obj(coll,species[k].name,species[k],(x,y,.004),R.uniform(0,TAU),R.uniform(.85,1.35),group)


def furniture(mats):
    coll = collection("04  |  Abandoned furniture and plant")
    metal, wood = Mesh(1), Mesh(3)
    # One chair leg has buckled, the front seat lath lies in the weeds.
    for side in (-1,1):
        x = side*.245
        metal.tube([(x+.075*(side==1),-.23,.01),(x,-.19,.43),(x,.20,.46),
                    (x,.32,.94)],[.017]*4,tint("56716a"),7,True)
        metal.tube([(x,.28,.01),(x,.19,.45)],[.016,.017],tint("687b73"),7,True)
        metal.tube([(x,-.20,.21),(x,.23,.21)],[.010,.010],R.choice(IRON),5)
    for i in range(3):
        wood.box((0,-.105+i*.125,.454),(.56,.107,.037),tint(("917655","ad8a60","9d7955")[i]))
    for i in range(2):
        wood.box((0,.28+.025*i,.75+.135*i),(.55,.038,.092),tint("989375"))
    wood.box((.22,-.52,.036),(.53,.092,.038),tint("827455"),-.54)
    for i in (-1,1):
        for z in (.75,.89):
            metal.box((i*.24,.255+(z-.75)*.18,z),(.021,.014,.021),tint("5b5349"))
    pivot = obj(coll,"Broken slat chair",None,(-2.65,1.70,.035),-.73)
    for name,g,mat in (("Tubular legs",metal,"iron"),("Sun-bleached laths",wood,"wood")):
        o = obj(coll,name,g.data(name,mats[mat]),parent=pivot)
        o.rotation_euler.y = -.08
    g = Mesh(1)
    x,y = 3.45,3.62
    g.box((x,y,.12),(1.64,1.0,.23),tint("74776a"))
    g.box((x,y,.67),(1.44,.83,.94),tint("788980"))
    g.box((x,y,1.18),(1.53,.93,.09),tint("859a90"))
    g.box((x,y-.423,.69),(1.16,.019,.61),tint("313e40"))
    for j in range(10):
        z = .415+j*.059
        g.face(((x-.56,y-.467,z),(x+.56,y-.467,z),(x+.56,y-.428,z+.038),(x-.56,y-.428,z+.038)),tint("879187"))
    for side in (-1,1):
        g.box((x+side*.59,y-.44,.69),(.026,.032,.63),tint("716e5b"))
    # Old inspector's plate, screw heads and a goose-neck outlet.
    g.box((x+.42,y-.438,1.057),(.24,.012,.08),tint("c3aa79"))
    for j in range(3):
        g.box((x+.42,y-.447,1.04+j*.017),(.13-j*.023,.003,.004),tint("625c4d"))
    g.tube([(x-.40,y,1.21),(x-.40,y,1.43),(x-.42,y-.04,1.51),(x-.55,y-.14,1.52),
            (x-.61,y-.19,1.44)],[.087]*5,tint("76796b"),12,True)
    g.tube([(x+.61,y+.53,.12),(x+1.06,y+.53,.12),(x+1.17,y+.43,.12),
            (x+1.17,y-.18,.12)],[.046]*4,tint("817e70"),8)
    obj(coll,"Intake with louvres and breather",g.data("Weathered sheet metal",mats["iron"]))


def horizon(mats):
    coll = collection("05  |  The far city")
    g = Mesh()
    g.box((0,0,-27.3),(234,234,.6),tint("879b9e"))
    # Layered ridgelines and low blocks give parallax beyond the edge of the roof.
    for layer, radius in enumerate((152,116)):
        ridge = []
        for j in range(192):
            a = TAU*j/192
            z = (4-layer*4 + 3*m.sin(a*5+.7)+2.6*m.cos(a*11+layer)+
                 1.5*m.sin(a*24+layer*2)+.55*m.cos(a*66))
            ridge.append((radius*m.sin(a),radius*m.cos(a),z))
        for j,p in enumerate(ridge):
            q = ridge[(j+1)%len(ridge)]
            g.face(((p[0],p[1],-39),(q[0],q[1],-39),q,p),tint(("98abb0","889ea6")[layer]))
    for i in range(155):
        a = TAU*(i+R.random())/155
        radius = R.uniform(46,110)
        x,y = radius*m.sin(a), radius*m.cos(a)
        w,d = R.uniform(1.8,7),R.uniform(2.2,6)
        z = R.uniform(-9.6,.3)+(2.3 if i%13==0 else 0)
        col = R.choice(["91a1a2","909ea2","909b9f","84989b","a0a6a1","8799a2"])
        g.box((x,y,(z-28)/2),(w,d,z+28),tint(col))
        g.box((x,y,z+.07),(w*1.026,d*1.026,.14),shade(tint(col),1.04))
        if i%3==0:
            g.box((x,y,z+.38),(w*.4,d*.45,.76),shade(tint(col),1.07))
        if i%3!=1:
            # Windows face the terrace from either side of the distant blocks.
            for j in range(4):
                yy = y-m.copysign(d*.505,y)
                xx = x-m.copysign(w*.505,x)
                g.box((x,yy,z-.65-j*1.33),(w*.78,.05,.38),shade(tint(col),.91))
                g.box((xx,y,z-.65-j*1.33),(.05,d*.73,.38),shade(tint(col),.88))
        if i%17==0:
            g.tube([(x,y,z),(x,y,z+2.5)],[.055,.034],shade(tint(col),.87),4)
            g.box((x,y,z+2.0),(1.47,.075,.065),tint(col))
    obj(coll,"City beyond the eaves",g.data("Distant rooflines",mats["distance"]))


def skydome(image):
    coll = collection("06  |  Weather")
    g = Mesh()
    for j in range(30):
        for i in range(80):
            uv = [(i/80,j/30),((i+1)/80,j/30),((i+1)/80,(j+1)/30),(i/80,(j+1)/30)]
            pts = []
            for u,v in uv:
                a, lat = (u-.5)*TAU, (v-.5)*m.pi
                pts.append((210*m.sin(a)*m.cos(lat),210*m.cos(a)*m.cos(lat),210*m.sin(lat)))
            g.face(pts,(255,255,255))
            g.uvs[-4:] = uv
    mat = bpy.data.materials.new("Cloud painting")
    mat.use_nodes = True
    nodes, link = mat.node_tree.nodes, mat.node_tree.links.new
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = image
    emission = nodes.new("ShaderNodeEmission")
    link(tex.outputs[0],emission.inputs[0])
    link(emission.outputs[0],nodes.get("Material Output").inputs[0])
    sky = obj(coll,"Cloud vault",g.data("Painted celestial sphere",mat))
    sky.visible_shadow = False


def cameras_and_sun():
    coll = collection("07  |  Lenses and daylight")
    for name,eye,aim,fov in (
        ("lowWide",(-.93,-4.36,.40),(.32,4.52,2.15),55),
        ("highWide",(-4.84,-4.39,3.12),(.50,1.38,.65),55),
        ("flowers",(3.99,.41,.56),(4.80,1.89,.51),31),
    ):
        data = bpy.data.cameras.new(name)
        data.sensor_fit = 'VERTICAL'
        data.lens = data.sensor_height/(2*m.tan(m.radians(fov)/2))
        data.clip_start, data.clip_end = .045, 380
        camera = obj(coll,name,data,eye)
        camera.rotation_euler = (V(aim)-V(eye)).to_track_quat('-Z','Y').to_euler()
        if name=="lowWide":
            bpy.context.scene.camera = camera
    sun = obj(coll,"Daylight in the opening",bpy.data.lights.new("Break in the weather",'SUN'),(2.2,19,8.2))
    sun.data.energy, sun.data.angle = 3.0, .10
    sun.data.color = (1,.88,.69)
    sun.rotation_euler = (-sun.location).to_track_quat('-Z','Y').to_euler()


def build(directory):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    scene = bpy.context.scene
    scene.name = "Rain garden above the city"
    scene.render.resolution_x, scene.render.resolution_y = 1920,1080
    scene.world = bpy.data.worlds.new("Blue skylight")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (.49,.63,.80,1)
    mats = {key: material(name,rough,metal,atlas) for key,name,rough,metal,atlas in (
        ("slab","Damp concrete",.83,.02,True), ("iron","Iron and flaking enamel",.74,.17,True),
        ("plant","Botanical pigment",.80,0,True), ("wood","Splintered teak",.76,0,True),
        ("water","Puddle",.13,.12,False), ("flat","Crevice",.98,0,False),
        ("distance","Distant masonry",.96,0,False),
    )}
    roof_surface(mats)
    balustrade(mats)
    plant(mats)
    furniture(mats)
    horizon(mats)
    print("Painting cloud volume", flush=True)
    skydome(paint_sky(directory))
    cameras_and_sun()
    bpy.context.view_layer.update()
    (HERE/"3d").mkdir(exist_ok=True)
    for size,suffix in ((1024,""),(4096,"-ultra")):
        color, normal = bake_atlas(directory,size)
        for mat in mats.values():
            nodes = mat.node_tree.nodes
            if nodes.get("Colour atlas"):
                nodes["Colour atlas"].image, nodes["Normal atlas"].image = color,normal
        for o in scene.objects:
            o.select_set(o.type != 'LIGHT' and (size==4096 or not o.get("ultra_detail")))
        path = HERE/"3d"/(NAME+suffix+".glb")
        bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,
                                  export_cameras=True,export_gpu_instances=True,
                                  export_vertex_color='ACTIVE',export_image_format='AUTO')
        size_mib = path.stat().st_size / 1024**2
        if size_mib > 9:
            raise ValueError(f"{path.name} exceeds the 9 MiB single-file loader budget")
        print(f"{path.name}: {size_mib:.2f} MiB", flush=True)
    bpy.ops.object.select_all(action='DESELECT')
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            area.spaces.active.region_3d.view_perspective = 'CAMERA'
            area.spaces.active.clip_end = 380
            area.spaces.active.shading.color_type = 'VERTEX'
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE),compress=True)


if __name__ == "__main__":
    with TemporaryDirectory(prefix="rooftop-bake-") as tmp:
        build(Path(tmp))
