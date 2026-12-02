"""Run in Blender: blender -b --python assets/we-will-be-okay/build-tokyo.py."""
from collections import defaultdict
import json
import math as m
from pathlib import Path
import random

import bpy
import numpy as np
from mathutils import Vector

HERE = Path(__file__).resolve().parent
OUTPUT = HERE / "3d"
OUTPUT.mkdir(exist_ok=True)
SOURCE = HERE.parents[1] / "We will be okay - Tokyo sets.blend"
LIBRARY = HERE.parents[1] / "We will be okay - Building library.blend"
DETAIL = "Fine detail"

# The atlas supplies authored surface detail. Vertex colours set each object's palette.
SURFACES = {
    "concrete": (0, .64, .07), "tar": (1, .44, .10), "roof": (2, .53, .22),
    "glass": (3, .26, .27), "wood": (4, .52, .03), "steel": (5, .39, .52),
    "water": (6, .21, .25), "leaf": (7, .86, 0), "paint": (8, .49, .04),
    "lamp": (9, .31, .06), "stone": (10, .6, .05), "tile": (11, .43, .28),
}


def atlas(size, path, normals=False):
    side = size // 4
    axis = np.arange(side, dtype=np.float32) / side
    u, v = np.meshgrid(axis, axis)
    rng = np.random.default_rng(2008)
    image = np.ones((size, size, 4), dtype=np.float32)
    for name, (index, _, _) in SURFACES.items():
        noise = rng.normal(0, .018, (side, side)).astype(np.float32)
        broad = np.sin(28*u + 8*np.sin(v*11)) * np.cos(21*v-u*9)
        marbling = np.sin(79*u + 58*v + 5*np.sin(8*v))
        tone = .77 + .065*broad + .035*marbling + noise
        if name == "concrete":
            speckle = np.sin(538*u+7*np.cos(129*v))*np.sin(472*v+4*np.sin(u*622))
            stain = .5 + .5*np.sin(17*u+5*np.sin(12*v)+16*v)
            pores = np.minimum(0, speckle+.44)
            tone += .045*pores - .13*stain**6
            tone -= .11 * ((u % .5 < .009) | (v % .5 < .008))
            tone -= .13 * (np.abs(np.sin(23*u+3*np.sin(v*18))) < .012)
        elif name == "tar":
            tone = .75 + .035*broad + .019*marbling + noise
            tone += .017 * np.sin(348*u) * np.sin(269*v)
            tone -= .22 * (np.abs(u-.2+.037*np.sin(25*v)) < .002)
        elif name == "roof":
            tone -= .22 * (u % .125 < .012)
            tone += .07 * (u % .125 > .11)
        elif name == "glass":
            tone = .40 + .25*v + .15*np.sin(5*u+2*v)**2 + noise
            tone += .20*(np.abs(v-.74+.17*u)<.018)
            tone *= np.where((u < .035) | (u > .965) | (v < .038), .68, 1)
        elif name == "wood":
            tone += .085 * np.sin(230*u + 5*np.sin(v*11+u*36))
            tone += .055 * np.sin(640*u + 6*np.sin(v*9))
        elif name == "water":
            tone = .63 + .18*np.sin(117*v+5*np.sin(u*12)+2*np.sin(v*38))**6 + .08*broad
        elif name == "leaf":
            tone = .69 + .22*v + .08*broad + .075*(np.abs(u-.5)<.025)
        elif name == "lamp":
            tone = .86 + .11*np.sin(m.pi*u)*np.sin(m.pi*v) + noise*.25
        elif name == "tile":
            tone -= .19*((u % .1 < .012) | ((v+.045*(np.floor(u*10)%2)) % .09 < .008))
        x, y = (index % 4)*side, (index // 4)*side
        if normals:
            strength = {"concrete":6,"tar":5,"roof":4,"wood":4,"tile":4.5,"stone":4}.get(name, 1.1)
            du=(np.roll(tone,-1,axis=1)-np.roll(tone,1,axis=1))*strength
            dv=(np.roll(tone,-1,axis=0)-np.roll(tone,1,axis=0))*strength
            length=np.sqrt(1+du*du+dv*dv)
            cell=.5+.5*np.stack((-du/length,-dv/length,1/length),axis=-1)
        else:
            cell = np.clip(tone, .18, 1)[...,None]
        image[y:y+side, x:x+side, :3] = cell
    texture = bpy.data.images.new(("Surface relief " if normals else "Weathered surfaces ") + str(size), width=size, height=size)
    if normals:
        texture.colorspace_settings.name="Non-Color"
    texture.pixels.foreach_set(image.ravel())
    texture.filepath_raw = str(path)
    texture.file_format = "JPEG"
    texture.save()
    texture.pack()
    return texture


def linear(c):
    return c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4


class Geometry:
    def __init__(self, seed):
        self.rng = random.Random(seed)
        self.batches = defaultdict(lambda: [[], [], [], []])

    def face(self, points, mat, color, detail=False):
        vertices, faces, colors, uv = self.batches[(mat, detail)]
        n = len(vertices)
        vertices.extend(points)
        faces.append(tuple(range(n, n+len(points))))
        colors.append((*[linear(c) for c in color], 1))
        tile = SURFACES[mat][0]
        u, v = tile % 4, tile // 4
        uv.append([((u+x)/4, (v+y)/4) for x,y in
                   ((.025,.025),(.975,.025),(.975,.975),(.025,.975))[:len(points)]])

    def box(self, x,y,z,w,d,h, mat,color, angle=0, detail=False):
        c,s = m.cos(angle),m.sin(angle)
        points = [(x+a*c-b*s,y+a*s+b*c,z+t) for t in (0,h)
                  for a,b in ((-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2))]
        for ids, shade in (((0,1,5,4),.85),((1,2,6,5),.93),((2,3,7,6),.85),
                           ((3,0,4,7),.93),((4,5,6,7),1)):
            self.face([points[i] for i in ids], mat, tuple(q*shade for q in color), detail)

    def bar(self, a,b,r,mat,color, sides=6,detail=False):
        a,b = Vector(a),Vector(b)
        axis = (b-a).normalized()
        tangent = axis.cross(Vector((0,0,1) if abs(axis.z)<.9 else (1,0,0))).normalized()
        bitangent = axis.cross(tangent)
        ring = [r*(m.cos(i*m.tau/sides)*tangent + m.sin(i*m.tau/sides)*bitangent) for i in range(sides)]
        for i in range(sides):
            j = (i+1)%sides
            self.face((a+ring[i],a+ring[j],b+ring[j],b+ring[i]),mat,color,detail)

    def flat(self, x,y,z,w,d,mat,color):
        self.face(((x-w/2,y-d/2,z),(x+w/2,y-d/2,z),(x+w/2,y+d/2,z),(x-w/2,y+d/2,z)),mat,color)

    def glazing(self, x,y,z,w,h,side,mat,color,detail=False,axis="y"):
        if axis=="y":
            points=((x-w/2,y,z),(x+w/2,y,z),(x+w/2,y,z+h),(x-w/2,y,z+h))
            direction=-1
        else:
            points=((x,y-w/2,z),(x,y+w/2,z),(x,y+w/2,z+h),(x,y-w/2,z+h))
            direction=1
        self.face(points if side==direction else points[::-1],mat,color,detail)

    def place(self, prototype, x, y, scale=1, angle=0, z=0):
        sn,cs=m.sin(angle),m.cos(angle)
        for key,(vertices,faces,colors,uvs) in prototype.batches.items():
            dest,polygons,tints,mapping=self.batches[key]
            start=len(dest)
            dest.extend((x+scale*(cs*a-sn*b),y+scale*(sn*a+cs*b),z+scale*c)
                        for a,b,c in vertices)
            polygons.extend(tuple(start+i for i in face) for face in faces)
            tints.extend(colors)
            mapping.extend(uvs)

    def build(self, scene, materials, collection=None, prefix=""):
        for (kind,detail), (verts,faces,colors,uvs) in self.batches.items():
            name = f"{prefix}{kind} — {DETAIL if detail else 'Base'}"
            mesh = bpy.data.meshes.new(name)
            mesh.from_pydata(verts, [], faces)
            mesh.update()
            layer = mesh.uv_layers.new()
            color = mesh.color_attributes.new(name="Surface tint", type="FLOAT_COLOR", domain="CORNER")
            flat_uv, flat_color = [], []
            for uv, tint in zip(uvs,colors):
                flat_uv.extend(q for pair in uv for q in pair)
                flat_color.extend(tint*len(uv))
            layer.data.foreach_set("uv",flat_uv)
            color.data.foreach_set("color",flat_color)
            mesh.materials.append(materials[kind])
            obj = bpy.data.objects.new(name,mesh)
            label = DETAIL if detail else "Architecture"
            target = collection if collection is not None else scene.collection.children[f"{scene.name} · {label}"]
            target.objects.link(obj)
            obj["ultra_detail"] = detail


PALETTES = [(.52,.58,.64),(.68,.66,.61),(.37,.45,.55),(.54,.49,.44),(.63,.65,.62)]
INK = (.20,.26,.30)
STEEL = (.36,.43,.45)
LEAF = (.27,.43,.31)
STONE = (.52,.55,.53)
ROAD = (.31,.36,.40)
ORANGE = (.72,.23,.13)
GLOW = (.98,.73,.42)


def building_library():
    models={}
    concrete=(.61,.61,.56)
    slats=(.47,.49,.46)
    glass=(.37,.52,.60)
    def model(name):
        g=Geometry(len(name)*144)
        models[name]=g
        return g

    g=model("Rainline apartments")
    g.box(0,0,0,16.6,14.1,20.2,"concrete",concrete)
    g.box(0,0,20.2,17.4,14.7,.42,"roof",(.50,.54,.55))
    g.box(-4,1.9,20.45,5.2,5,3.23,"concrete",concrete)
    g.box(-4,1.9,23.68,5.4,5.2,.25,"roof",slats)
    for i in range(6):
        z=1.5+3.21*i
        for side in (-1,1):
            g.box(0,side*7.73,z,15.5,1.52,.20,"concrete",concrete)
            g.box(0,side*8.41,z+.2,15.6,.16,.49,"tile",(.52,.56,.54))
            g.bar((-7.76,side*8.39,z+1.24),(7.76,side*8.39,z+1.24),.025,"steel",STEEL,4)
            for j in range(7):
                x=j*2.45-7.33
                g.box(x,side*8.39,z+.65,.034,.034,.61,"steel",STEEL,detail=True)
            for j in range(6):
                x=j*2.45-6.125
                g.glazing(x,side*7.061,z+.1,1.77,1.94,side,"lamp" if (i+j)%7==1 else "glass",
                          (.88,.70,.47) if (i+j)%7==1 else glass)
                g.box(x+.9,side*7.55,z+.21,.53,.44,.39,"steel",(.62,.65,.64),detail=True)
            for x in (-6.4,1.25,7.7):
                g.box(x,side*7.6,z+.22,.08,1.18,2.18,"tile",(.58,.62,.59),detail=True)
    for x in (-7.7,7.7):
        g.bar((x,-7.2,.33),(x,-7.2,20.43),.048,"steel",STEEL,6)

    g=model("West Lantern office")
    for w,d,z,h,c in ((30.2,22,0,12.2,(.59,.61,.62)),(23,17.6,12.2,54.3,glass),
                      (20,15.6,66.5,11.3,glass),(12.4,11,77.8,5.5,(.55,.58,.62))):
        g.box(0,0,z,w,d,h,"glass" if z in (12.2,66.5) else "tile",c)
        g.box(0,0,z+h,w+.4,d+.4,.34,"steel",(.47,.53,.55))
    for i in range(16):
        z=13+i*3.3
        for side in (-1,1):
            y=side*8.84
            g.glazing(.0,y,z,22.8,.33,side,"steel",(.67,.72,.71))
            for j in range(12):
                x=-10.35+j*1.88
                g.glazing(x,y+side*.03,z+.37,.10,2.93,side,"steel",(.54,.61,.63),detail=True)
                if (i*13+j*9)%17<3:
                    g.glazing(x+.9,y+side*.05,z+.51,1.49,2.16,side,"lamp",(.97,.78,.53))
            g.glazing(side*11.54,0,z,17.3,.28,side,"steel",(.67,.72,.71),axis="x")
    for side in (-1,1):
        g.box(side*11.71,-8.85,12.06,.31,.35,54.28,"steel",(.61,.66,.66))
        g.box(side*7.1,-8.95,61,.071,.19,5.2,"lamp",GLOW,detail=True)
        g.box(side*5.3,2.04,83.3,1.9,3.3,1.34,"steel",STEEL)
    g.box(2,3.9,83.18,2.7,2.1,2.4,"steel",STEEL)
    g.bar((2,4,85),(2,4,93),.11,"steel",STEEL)

    g=model("Yoyogi clock silhouette")
    g.box(0,0,0,24,25,106,"tile",(.55,.56,.59))
    for side in (-1,1):
        g.glazing(0,side*12.54,8,17.3,96,side,"glass",glass)
        for i in range(24):
            z=8+i*4.02
            g.glazing(0,side*12.59,z,17.6,.4,side,"steel",slats)
        for x in (-9,-5.75,5.75,9):
            g.box(x,side*12.6,1,.60,.69,107,"steel",(.63,.63,.61))
    for i,(w,h) in enumerate(((23,8.4),(20,6.7),(16.4,6.1),(13.2,7.6),(9.2,7.5))):
        z=106+sum((8.4,6.7,6.1,7.6,7.5)[:i])
        g.box(0,0,z,w,w,h,"tile",(.62,.61,.63))
        g.box(0,0,z+h,w+.45,w+.45,.43,"steel",(.49,.54,.58))
    g.bar((0,0,142.3),(0,0,155),.27,"steel",STEEL)
    g.box(0,0,154.7,.66,.66,.65,"lamp",(1,.39,.25))
    for side in (-1,1):
        yy=side*11.52
        for i in range(32):
            a,b=i*m.tau/32,(i+1)*m.tau/32
            edge=((3.85*m.cos(a),yy,110+3.63*m.sin(a)),(3.85*m.cos(b),yy,110+3.63*m.sin(b)))
            g.face(((0,yy,110),*edge),"glass",(.30,.36,.41))
        for i in range(12):
            a=i*m.tau/12
            g.bar((2.98*m.cos(a),yy+side*.09,110+2.8*m.sin(a)),
                  (3.34*m.cos(a),yy+side*.09,110+3.18*m.sin(a)),.065,"lamp",(.89,.76,.53),4)
        g.bar((0,yy+side*.18,110),(1.14,yy+side*.18,112.14),.085,"lamp",GLOW,4)
        g.bar((0,yy+side*.20,110),(-1.77,yy+side*.20,109.28),.11,"lamp",GLOW,4)

    g=model("Railway corner shops")
    g.box(0,0,0,9.2,9.7,8.15,"tile",(.61,.53,.45))
    g.box(0,0,8.15,9.57,10,.35,"roof",(.43,.49,.47))
    g.box(-2,1.3,8.45,3.75,3.35,1.35,"wood",(.49,.42,.36))
    for x in (-2.4,2.4):
        g.glazing(x,-4.87,.45,3.6,2.2,-1,"glass",(.46,.52,.49))
        g.glazing(x,-4.9,4.8,3.2,1.42,-1,"lamp" if x<0 else "glass",(.87,.72,.51) if x<0 else glass)
        g.box(x,-5.17,3.1,4.32,.74,.22,"roof",(.33,.47,.45))
        g.box(x,-4.99,6.41,3.45,.25,.14,"concrete",concrete)
        for j in range(5):
            g.box(x-1.46+j*.73,-4.93,.38,.06,.14,2.34,"steel",STEEL,detail=True)
    g.box(4.38,-3.6,8.38,.65,1.37,.7,"steel",STEEL)
    return models


def building(g,x,y,w,d,h,style=0):
    r = g.rng
    base = r.choice(PALETTES)
    g.box(x,y,0,w,d,h,"concrete",base)
    g.box(x,y,h,w*1.024,d*1.024, min(2,h*.09),"roof",(.54,.58,.60))
    if h<8:
        return
    g.box(x+w*.20,y+d*.17,h+1,w*.28,d*.3,min(5,h*.18),"concrete",base)
    if h>40:
        g.box(x-w*.22,y-d*.18,h+1,w*.21,d*.23,min(8,h*.2),"steel",STEEL)
    floors = max(1,min(25,int(h/(4.3 if style else 5.7))))
    columns = max(1, min(10,int(w/5)))
    for floor in range(1,floors):
        z = floor*h/floors
        window_height = h/floors*(.55 if style==0 else .69)
        for side in (-1,1):
            # Broad ribbons carry the façade at a distance. The second layer adds lit units and fins.
            yy = y+side*(d/2+.04)
            g.glazing(x,yy,z,w*.89,window_height,side,"glass",(.32,.46,.56))
            for col in range(columns):
                xx=x+w*((col+.5)/columns-.5)
                lit = r.random() < (.22 if style else .15)
                g.glazing(xx,yy+side*.07,z+.04,w/columns*.68,window_height*.85,side,
                          "lamp" if lit else "glass",GLOW if lit else (.43,.58,.68),detail=True)
                if style:
                    g.box(xx-w/(columns*2),yy+side*.14,z,.16,.25,window_height,
                          "steel",STEEL,detail=True)
            g.glazing(x+side*(w/2+.04),y,z,d*.85,window_height,side,"glass",(.34,.49,.58),axis="x")
    if r.random()<.22:
        g.bar((x,y,h+1),(x,y,h+max(3,h*.13)),.21,"steel",STEEL,detail=True)


def foliage(g,x,y,z,width,height,pink=False,detail=False,close=True):
    r=g.rng
    shades = ((.67,.41,.51),(.82,.58,.66),(.95,.75,.77)) if pink else (
        (.29,.44,.30),(.39,.53,.34),(.53,.61,.36),(.24,.39,.28))
    for _ in range((38 if detail else 43) if close else 12):
        a = r.random()*m.tau
        v = r.random()**.6
        xx,yy = x+m.cos(a)*v*width,y+m.sin(a)*v*width
        zz=z+r.uniform(.12,.88)*height + (1-v)*height*.16
        s=width*r.uniform(.13,.27) if close else width*r.uniform(.18,.43)
        color=r.choice(shades)
        b=r.random()*m.tau
        ax,ay=m.cos(b)*s,m.sin(b)*s
        bx,by=-ay*.48,ax*.48
        tip=(xx+ax,yy+ay,zz+s*.43)
        heel=(xx-ax,yy-ay,zz-s*.24)
        ridge=(xx,yy,zz+s*.24)
        left=(xx+bx,yy+by,zz)
        right=(xx-bx,yy-by,zz)
        g.face((heel,left,tip,ridge),"leaf",color,detail)
        g.face((heel,ridge,tip,right),"leaf",tuple(c*.88 for c in color),detail)


def tree(g,x,y,z,h,pink=False,close=True):
    g.bar((x,y,z),(x+.13*h,y+.08*h,z+h*.76),h*.035,"wood",(.33,.27,.23),5)
    for i in range(4):
        a=i*m.tau/4
        xx,yy=x+m.cos(a)*h*.25,y+m.sin(a)*h*.22
        g.bar((x+.05*h,y,z+h*.42),(xx,yy,z+h*.82),h*.017,"wood",(.33,.27,.23),5)
        foliage(g,xx,yy,z+h*.60,h*.34,h*.40,pink,close=close)
        if close:
            foliage(g,xx,yy,z+h*.62,h*.36,h*.36,pink,True)


def tokyo(g, floor, buildings):
    floor.flat(0,0,-.42,9000,9000,"tar",(.34,.42,.46))
    r=g.rng
    for ix in range(-22,23):
        for iy in range(-22,23):
            x,y=ix*62,iy*61
            canal=154+48*m.sin(y*.005)
            if abs(x-canal)<50 or (x>65 and y<-650):
                continue
            # The Shiba / Tokyo Tower parcel cluster leaves a break in the fictional grid.
            if -272<x<-26 and -95<y<160:
                continue
            if abs(y+285-x*.47)<32 and x<120:
                continue
            if any(abs(x-cx)<23 and abs(y-cy)<23 for cx,cy in ((-73,-53),(-208,-127),(-120,191),
                       (-29,114),(-264,102),(232,122),(-245,-220),(-31,-179))):
                continue
            floor.flat(x,y,-.015,r.uniform(47,55),r.uniform(46,53),"concrete",(.37,.43,.45))
            if (ix+2*iy)%19==0:
                floor.flat(x,y,.02,51,50,"leaf",(.28,.43,.38))
                for j in range(3):
                    tree(g,x+r.uniform(-19,19),y+r.uniform(-19,19),0,r.uniform(5,10),close=False)
                continue
            for j in range(2 if abs(x)+abs(y)<650 else 1):
                xx=x+(-12 if j==0 else 12)+r.uniform(-5,5)
                high=r.random() < .12 and abs(x)+abs(y)<760
                h=r.uniform(36,103) if high else r.uniform(5,25)
                if abs(x)<130 and abs(y)<160: h*=.67
                building(g,xx,y+r.uniform(-13,13),r.uniform(12,26),r.uniform(13,37),h,high)
            if abs(x)+abs(y)<950:
                for j in range(3):
                    floor.flat(x-29,y+j*16-16,.02,.45,7,"paint",(.68,.72,.68))
    # A diagonal rail corridor interrupts the regular blocks and guides the aerial camera.
    for x in range(-1350,135,12):
        y=x*.47-285
        g.box(x,y,.24,13.6,10,.51,"concrete",(.42,.48,.48),m.atan(.47))
        for offset in (-2.2,2.2):
            g.bar((x-6,y-2.82+offset,.79),(x+6,y+2.82+offset,.79),.16,"steel",(.53,.60,.62),4)
    for x in range(-2600,2601,95):
        for y in range(-2550,2551,93):
            if abs(x)<1410 and abs(y)<1410: continue
            h=r.uniform(4,36)
            g.box(x+r.uniform(-22,22),y+r.uniform(-22,22),0,r.uniform(16,46),
                  r.uniform(17,52),h,"concrete",r.choice(PALETTES))
    # Ribbon of water and its three crossings.
    for y in range(-1500,1500,10):
        x=154+48*m.sin(y*.005)
        end=154+48*m.sin((y+10)*.005)
        floor.face(((x-35,y,0),(x+35,y,0),(end+35,y+10,0),(end-35,y+10,0)),
               "water",(.17,.35,.44))
    for y in (-360,-74,293):
        x=154+48*m.sin(y*.005)
        g.box(x,y,.8,120,14,2,"concrete",STONE)
        for side in (-1,1):
            g.box(x,y+side*6.9,3,121,.7,.9,"steel",STEEL)
            for i in range(-5,6):
                g.bar((x+i*10,y+side*6,1),(x+i*10,y+side*6,15),.18,"steel",STEEL,detail=True)
    floor.flat(-151,27,.01,243,254,"leaf",(.28,.43,.38))
    for name,x,y,scale,angle in (
        ("West Lantern office",-73,-53,1.0,.17),
        ("West Lantern office",232,122,1.14,-.12),
        ("Yoyogi clock silhouette",-120,191,.89,.14),
        ("Rainline apartments",-208,-127,1.31,-.16),
        ("Rainline apartments",-29,114,1.09,.26),
        ("Rainline apartments",-264,102,1.63,.05),
        ("West Lantern office",-245,-220,1.07,.21),
        ("Railway corner shops",-31,-179,1.55,-.08),
    ):
        buildings_at(floor,g,buildings[name],x,y,scale,angle)

    # Reuse a subset of the Unmei Shiba district's attributed building footprints.
    parcels=json.loads((HERE.parent/"unmei/tokyo-tower-district.geojson").read_text(encoding="utf-8"))
    selected=[]
    for feature in parcels["features"]:
        if feature["geometry"]["type"]!="Polygon": continue
        ring=feature["geometry"]["coordinates"][0][:-1]
        if not ring or len(ring)>44: continue
        lon=sum(p[0] for p in ring)/len(ring)
        lat=sum(p[1] for p in ring)/len(ring)
        x=(lon-139.7458)*41500
        y=(lat-35.6586)*51000
        if abs(x)>113 or abs(y)>112 or m.hypot(x,y)<22: continue
        selected.append((x,y,ring,lon,lat,feature))
    for x,y,ring,lon,lat,f in selected[:180]:
        points=[(x-150+(a-lon)*41500,y+30+(b-lat)*51000) for a,b in ring]
        if sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(points,points[1:]+points[:1]))<0: points.reverse()
        h=min(35,max(3,f["properties"].get("height_m",9)*.66))
        color=r.choice(PALETTES)
        for a,b in zip(points,points[1:]+points[:1]):
            g.face(((*a,0),(*b,0),(*b,h),(*a,h)),"concrete",color)
        from mathutils.geometry import tessellate_polygon
        for triangle in tessellate_polygon([[Vector((*p,h)) for p in points]]):
            g.face([(*points[i],h) for i in triangle],"roof",(.52,.59,.61))
    print("Reused Shiba parcels:",len(selected[:180]))
    for i in range(42):
        a=r.random()*m.tau
        dist=r.uniform(33,103)
        tree(g,-150+m.cos(a)*dist,30+m.sin(a)*dist,0,r.uniform(5,11),close=False)
    # Japan-red lattice landmark with tapered structural legs and two decks.
    cx,cy=-150,30
    red=(.87,.26,.12)
    def leg(i,h):
        w=2+20*(1-h/159)**1.55
        return (cx+(-1 if i in (0,3) else 1)*w,cy+(-1 if i<2 else 1)*w,h)
    for h in range(0,150,10):
        for i in range(4):
            j=(i+1)%4
            g.bar(leg(i,h),leg(i,h+10),.68,"paint",red)
            g.bar(leg(i,h),leg(j,h),.42,"paint",red)
            g.bar(leg(i,h),leg(j,h+10),.34,"paint",red)
            g.bar(leg(j,h),leg(i,h+10),.26,"paint",red,detail=True)
    for z,w in ((53,34),(108,19)):
        g.box(cx,cy,z,w,w,4.8,"glass",(.81,.76,.61))
        g.box(cx,cy,z+4.8,w+1,w+1,1,"paint",red)
    g.bar((cx,cy,146),(cx,cy,181),1,"paint",red)
    g.box(cx,cy,180,2.2,2.2,2,"lamp",(1,.43,.22))
    # Distinct silhouettes inspired by the Shinjuku skyline.
    for x,y in ((-286,230),(-250,230)):
        building(g,x,y,32,35,97,1)
        g.box(x,y,97,30,28,12,"glass",(.41,.47,.56))
        g.box(x,y,109,22,24,10,"steel",STEEL)
        g.box(x,y,119,14,16,6,"roof",(.55,.59,.65))
    g.box(-268,230,42,43,31,41,"concrete",(.54,.56,.60))
    for z,w,dx in ((0,42,0),(26,35,-4),(52,29,-7),(77,22,-9),(100,15,-10)):
        g.box(-53+dx,233,z,w,36,26,"glass",(.47,.57,.62))
        g.box(-53+dx,233,z+25.8,w+1,37,.7,"steel",STEEL)


def fence(g,x,y0,y1,base,side=1):
    count=round((y1-y0)/2)
    for i in range(count+1):
        y=y0+(y1-y0)*i/count
        z=base(y)
        g.bar((x,y,z),(x,y,z+2.34),.052,"steel",STEEL)
        if i<count:
            yy=y0+(y1-y0)*(i+1)/count
            for h in (.2,1.16,2.32):
                g.bar((x,y,z+h),(x,yy,base(yy)+h),.026,"steel",STEEL,4)
            for k in range(12):
                u=y+(yy-y)*k/12
                g.bar((x,u,base(u)+.22),(x,u,base(u)+2.3),.009,"steel",STEEL,4,True)
            for k in range(9):
                h=.31+k*.235
                g.bar((x,y,z+h),(x,yy,base(yy)+h),.009,"steel",STEEL,4,True)
        for k in range(2):
            if (k+i*3)%4 != 0:
                foliage(g,x+.13*side,y+g.rng.uniform(-.36,.36),z+.04+k*.98,.37,1.06)
                foliage(g,x+.17*side,y,z+k*.89,.44,.97,detail=True)


def puddle(g,x,y,z,wx,ly):
    r=g.rng
    ring=[(x+wx*m.cos(a)*r.uniform(.82,1.2),y+ly*m.sin(a)*r.uniform(.81,1.14),z)
          for a in (i*m.tau/17 for i in range(17))]
    for a,b in zip(ring,ring[1:]+ring[:1]):
        g.face(((x,y,z),a,b),"water",(.27,.40,.47))


def torii(g,x,y,z):
    for side in (-1,1):
        a=(x+side*1.36,y,z)
        b=(x+side*1.17,y,z+3.05)
        g.bar(a,b,.19,"wood",ORANGE,16)
        g.bar(a,(x+side*1.34,y,z+.44),.206,"steel",INK,12)
        g.box(x+side*1.36,y,z-.04,.52,.54,.13,"stone",STONE)
    g.box(x,y,z+2.3,3.68,.28,.22,"wood",ORANGE)
    g.box(x,y,z+2.54,.35,.3,.56,"wood",(.59,.21,.13))
    g.box(x,y-.174,z+2.52,.29,.08,.45,"steel",INK)
    for i in range(20):
        a,b=-2.23+i*.223,-2.23+(i+1)*.223
        ap,bp=z+3.01+.19*(abs(a)/2.23)**3,z+3.01+.19*(abs(b)/2.23)**3
        for h,depth,color,kind in ((0,.41,ORANGE,"wood"),(.17,.53,INK,"steel")):
            g.face(((x+a,y-depth/2,ap+h),(x+b,y-depth/2,bp+h),
                    (x+b,y-depth/2,bp+h+.16),(x+a,y-depth/2,ap+h+.16)),kind,color)
            g.face(((x+b,y+depth/2,bp+h),(x+a,y+depth/2,ap+h),
                    (x+a,y+depth/2,ap+h+.16),(x+b,y+depth/2,bp+h+.16)),kind,color)
            g.face(((x+a,y-depth/2,ap+h+.16),(x+b,y-depth/2,bp+h+.16),
                    (x+b,y+depth/2,bp+h+.16),(x+a,y+depth/2,ap+h+.16)),kind,color)
    for i in range(12):
        a=(x-1.14+i*.19,y-.24,z+2.62-.16*m.sin(i*m.pi/12))
        b=(a[0]+.19,a[1],z+2.62-.16*m.sin((i+1)*m.pi/12))
        g.bar(a,b,.025,"wood",(.78,.66,.42),6)
        if i%3==1:
            g.face((a,(a[0]+.12,a[1],a[2]-.06),(a[0]+.02,a[1],a[2]-.26),
                    (a[0]-.08,a[1],a[2]-.2)),"paint",(.86,.87,.74))


def buildings_at(floor,g,model,x,y,scale,angle):
    floor.flat(x,y,.035,39*scale,31*scale,"stone",(.45,.48,.47))
    g.place(model,x,y,scale,angle)


def roof(g, floor, buildings):
    r=g.rng
    ground=24
    floor.flat(0,37,-.25,635,630,"tar",ROAD)
    for x in range(-270,271,29):
        for y in range(-35,292,26):
            if abs(x)<15 and -20<y<36: continue
            if any(abs(x-cx)<15 and abs(y-cy)<16 for cx,cy in ((-38,46),(41,60),(-60,112),(23,85))): continue
            building(g,x+r.uniform(-4,4),y+r.uniform(-3,3),r.uniform(10,20),r.uniform(12,20),r.uniform(6,23)+(24 if y>105 and r.random()<.29 else 0))
    for name,x,y,scale,angle in (
        ("Rainline apartments",-38,46,1.3,.12),("Rainline apartments",41,60,1.4,-.08),
        ("Yoyogi clock silhouette",-60,112,.48,.2),("West Lantern office",23,85,.60,.06),
    ):
        g.place(buildings[name],x,y,scale,angle)
    g.box(0,3,0,12.1,35,ground-.17,"concrete",(.44,.49,.48))
    floor.box(0,3,ground-.17,12.08,34.97,.17,"concrete",(.47,.50,.48))
    g.box(-4.26,-8.5,ground,1.2,2,2.4,"tile",(.37,.47,.44))
    g.box(-4.26,-8.48,ground+2.4,1.28,2.09,.2,"steel",(.44,.49,.46))
    for j in range(16):
        y=-13.6+j*2.1
        for i in range(5):
            x=-4.79+i*2.4
            tone=r.uniform(.48,.58)
            floor.flat(x,y,ground+.018,2.381,2.08,"concrete",(tone,tone+.022,tone+.002))
        if j%2==0 and j<14:
            puddle(floor,r.uniform(-1.6,1.35),y+.46,ground+.024,r.uniform(.26,.84),r.uniform(.45,.98))
        if j%5==1:
            x=-1.91
            floor.flat(x,y,ground+.022,.23,.43,"steel",(.28,.33,.32))
            for k in range(7):
                floor.box(x,y-.17+k*.053,ground+.023,.21,.013,.006,"tar",INK,detail=True)
    for j in range(29):
        x,y=r.uniform(-1.92,2.1),r.uniform(-12.5,12.7)
        a=r.uniform(.15,1.9)
        b=r.uniform(.002,.012)
        floor.face(((x,y,ground+.021),(x+b,y,ground+.021),
                    (x+b*2,y+a,ground+.021),(x-.083,y+a*.63,ground+.021)),
                   "tar",(.38,.43,.40),True)
    fence(g,-2.16,-14,7,lambda _:ground)
    g.box(5.64,3,ground,.45,35,.8,"concrete",(.48,.52,.49))
    g.box(-5.8,3,ground,.47,35,.67,"concrete",(.48,.52,.49))
    g.box(0,19.8,ground,12,.3,.54,"concrete",(.43,.48,.44))
    for y in range(-13,19):
        x=2.68+r.uniform(-.8,1.5)
        foliage(g,x,y,ground,r.uniform(.43,.88),r.uniform(.32,.87))
        foliage(g,x,y,ground+.12,.62,.52,detail=True)
    tree(g,4.72,12.2,ground,5.6,True)
    tree(g,-4.4,16,ground,3.7)
    g.box(.15,12.55,ground,4.5,5.4,.12,"stone",(.48,.52,.50))
    torii(g,.15,10,ground+.12)
    g.box(.15,16.3,ground+.12,2.04,1.53,1.72,"wood",(.51,.30,.24))
    g.box(.15,16.3,ground+.12,2.27,1.84,.16,"stone",(.50,.53,.50))
    g.box(.15,15.51,ground+.28,1.05,.05,1.27,"wood",(.28,.27,.25))
    for x in (-.71,-.36,.15,.66,1.01):
        g.box(x,15.48,ground+.29,.063,.052,1.36,"wood",(.64,.42,.31))
    for z in (.34,.69,1.18,1.7):
        g.box(.15,15.44,ground+z,1.91,.065,.049,"wood",(.62,.41,.29))
    g.box(.15,15.32,ground+1.56,.39,.2,.18,"steel",(.64,.49,.25))
    g.bar((.15,15.22,ground+1.52),(.15,15.22,ground+.51),.017,"wood",(.65,.52,.35))
    for side in (-1,1):
        panel=((-1.11,16.3+side*1.13,25.8),(1.41,16.3+side*1.13,25.8),
               (1.41,16.3,26.49),(-1.11,16.3,26.49))
        g.face(panel if side<0 else panel[::-1],"tile",(.29,.36,.36))
        for col in range(16):
            x=-1.1+col*.164
            g.bar((x,16.3+side*1.13,25.82),(x,16.3,26.51),.037,
                  "tile",(.40,.44,.43),5,detail=True)
        x=.15+side*2.72
        g.box(x,12,ground,.46,.53,.18,"stone",STONE)
        g.box(x,12,ground+.17,.21,.22,.72,"stone",STONE)
        g.box(x,12,ground+.89,.34,.33,.27,"lamp",GLOW)
        g.box(x,12,ground+1.15,.48,.49,.15,"tile",INK)
    for i in range(30):
        x,y=r.uniform(-2,2),r.uniform(-13,11)
        g.face(((x-.04,y,ground+.037),(x,y-.035,ground+.04),
                (x+.04,y,ground+.037),(x,y+.055,ground+.036)),"leaf",(.75,.51,.61),True)


def tabata(g, floor, buildings):
    r=g.rng
    floor.flat(0,42,-.2,760,810,"tar",ROAD)
    def z(y): return 1.7+y*.117
    for y in range(-13,41):
        floor.face(((-3.25,y,z(y)),(3.21,y,z(y)),(3.21,y+1,z(y+1)),(-3.25,y+1,z(y+1))),
               "tar",(.49,.53,.53))
        g.box(3.58,y+.5,-.1,.75,1.01,z(y)+.14,"stone",(.45,.49,.46))
        g.box(-3.46,y+.5,-.1,.36,1.01,z(y)+.14,"concrete",(.49,.51,.5))
        if y%3==0:
            floor.face(((-1.9,y,z(y)+.007),(1.9,y,z(y)+.007),(1.86,y+.035,z(y+.035)+.007),
                    (-1.81,y+.046,z(y+.046)+.007)),"paint",(.50,.55,.51))
        if y<27 and y%2==0:
            foliage(g,3.37,y,z(y),.38,.62)
    fence(g,-3.24,-12,40,z)
    fence(g,3.33,18,40,z,-1)
    for x in (-18,-13,-8):
        g.box(x,24,.025,3.25,153,.1,"stone",(.46,.48,.49))
        for side in (-1,1):
            g.box(x+side*.65,24,.2,.069,153,.1,"steel",(.66,.68,.70))
        for y in range(-47,94):
            g.box(x,y,.1,1.76,.23,.08,"wood",(.44,.36,.31),detail=y%2==0)
    for y in (-7,9,27,45,61):
        for x in (-22,-5.3):
            g.bar((x,y,0),(x,y,6.7),.082,"steel",STEEL)
        g.bar((-22,y,6.65),(-5.3,y,6.65),.072,"steel",STEEL)
        for x in (-18,-13,-8):
            g.bar((x,y,5.3),(x,y+16,5.3),.025,"steel",INK,4)
    for x in range(-145,145,17):
        for y in range(-22,157,19):
            if -26<x<10 and y<46: continue
            if abs(x+36)<13 and abs(y-46)<10: continue
            building(g,x+r.uniform(-2,2),y+r.uniform(-3,3),r.uniform(6,11),r.uniform(8,15),r.uniform(5,16))
    g.place(buildings["Railway corner shops"],-27.4,45.2,1.08,m.pi*.51)
    g.place(buildings["Rainline apartments"],-40,49,.79,.15)
    for i in range(12):
        y=8+i*4.9
        tree(g,4.64+r.uniform(-.6,.7),y,z(y)-.16,r.uniform(3.5,5.5),i in (1,3))
    # The canopy and footings make the location readable even during the train pass.
    g.box(-13,40,.10,3.3,27,.65,"stone",STONE)
    for y in range(31,54,5):
        g.box(-13,y,.67,.22,.27,3.1,"steel",STEEL)
    g.box(-13,41,3.7,3.8,25,.24,"roof",(.34,.47,.48))
    train = g.__class__(1088)
    for i in range(4):
        y=i*10
        train.box(-8,y,.38,2.52,9.75,2.81,"paint",(.64,.67,.66))
        train.box(-8,y,3.19,2.44,9.64,.24,"roof",(.5,.58,.6))
        train.box(-8,y,1,2.54,9.6,.21,"paint",(.30,.55,.46))
        for s in (-1,1):
            for j in range(6):
                train.box(-8+s*1.274,y-3.85+j*1.54,1.79,.039,1.12,.85,"lamp",(.86,.85,.68))
    return train


def materials(texture, relief):
    result={}
    for name, (_,roughness,metal) in SURFACES.items():
        mat=bpy.data.materials.new(name)
        mat.use_nodes=True
        bsdf=mat.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Roughness"].default_value=roughness
        bsdf.inputs["Metallic"].default_value=metal
        tex=mat.node_tree.nodes.new("ShaderNodeTexImage")
        tex.label="Colour atlas"
        tex.image=texture
        mat.node_tree.links.new(tex.outputs["Color"],bsdf.inputs["Base Color"])
        if name in {"concrete","tar","roof","wood","stone","tile"}:
            tex=mat.node_tree.nodes.new("ShaderNodeTexImage")
            tex.label="Normal atlas"
            tex.image=relief
            normal=mat.node_tree.nodes.new("ShaderNodeNormalMap")
            normal.inputs["Strength"].default_value=.56 if name in {"concrete","tar"} else .36
            mat.node_tree.links.new(tex.outputs["Color"],normal.inputs["Color"])
            mat.node_tree.links.new(normal.outputs["Normal"],bsdf.inputs["Normal"])
        if name=="lamp":
            bsdf.inputs["Emission Color"].default_value=(.62,.31,.12,1)
            bsdf.inputs["Emission Strength"].default_value=.37
        result[name]=mat
    return result


def camera_and_light(scene, name, loc, target, lens):
    cam=bpy.data.objects.new("Shot camera",bpy.data.cameras.new("Shot camera"))
    scene.collection.objects.link(cam)
    cam.location=loc
    cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.lens=lens
    cam.data.clip_end=5500
    scene.camera=cam
    sun=bpy.data.objects.new("Break in the clouds",bpy.data.lights.new("Break in the clouds",type="SUN"))
    scene.collection.objects.link(sun)
    sun.rotation_euler=(.42,-.53,-.38)
    sun.data.energy=1.8
    sun.data.angle=.18
    sun.data.color=(1,.82,.60)
    scene.world=bpy.data.worlds.new(name+" overcast")
    scene.world.use_nodes=True
    scene.world.node_tree.nodes.get("Background").inputs[0].default_value=(.34,.47,.62,1)
    scene.world.node_tree.nodes.get("Background").inputs[1].default_value=.78
    scene.render.resolution_x=3840
    scene.render.resolution_y=2160
    scene.render.resolution_percentage=100


def use_atlases(mats, color, normal):
    for mat in mats.values():
        for node in mat.node_tree.nodes:
            if node.label=="Colour atlas":
                node.image=color
            elif node.label=="Normal atlas":
                node.image=normal


def link_vertex_tints(mats):
    for mat in mats.values():
        nodes=mat.node_tree
        tex=next(n for n in nodes.nodes if n.label=="Colour atlas")
        tint=nodes.nodes.new("ShaderNodeVertexColor")
        tint.layer_name="Surface tint"
        multiply=nodes.nodes.new("ShaderNodeMixRGB")
        multiply.blend_type="MULTIPLY"
        multiply.inputs[0].default_value=1
        nodes.links.new(tex.outputs["Color"],multiply.inputs[1])
        nodes.links.new(tint.outputs["Color"],multiply.inputs[2])
        nodes.links.new(multiply.outputs["Color"],nodes.nodes.get("Principled BSDF").inputs["Base Color"])


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
small=atlas(1024,OUTPUT/"surface-1024.jpg")
large=atlas(4096,OUTPUT/"surface-4096.jpg")
small_normal=atlas(1024,OUTPUT/"normal-1024.jpg",normals=True)
large_normal=atlas(4096,OUTPUT/"normal-4096.jpg",normals=True)
models=building_library()
library=bpy.context.scene
library.name="Building library"
library_mats=materials(large,large_normal)
link_vertex_tints(library_mats)
for index,(name,g) in enumerate(models.items()):
    collection=bpy.data.collections.new(name)
    collection.asset_mark()
    library.collection.children.link(collection)
    g.build(library,library_mats,collection,f"{name} · ")
    # Display an uncluttered catalogue while keeping each asset's instance origin centered.
    offset=Vector(((index-1.5)*51,0,0))
    collection.instance_offset=offset
    for obj in collection.objects:
        obj.location=offset
# Save centered model assets before the location builders place their geometry.
bpy.ops.wm.save_as_mainfile(filepath=str(LIBRARY))

mats=materials(small,small_normal)
for name, generator, camera in (
    ("Tokyo",tokyo,((353,-456,897),(-90,87,0),41)),
    ("Rooftop",roof,((.24,-9.9,25.63),(.23,10.3,25.55),22)),
    ("Tabata",tabata,((.19,-8,2.39),(-1,22,4.85),25)),
):
    scene=bpy.data.scenes.new(name)
    bpy.context.window.scene=scene
    for label in ("Architecture",DETAIL):
        scene.collection.children.link(bpy.data.collections.new(f"{name} · {label}"))
    floor_collection=bpy.data.collections.new(f"{name} · Floor")
    scene.collection.children.link(floor_collection)
    g=Geometry(400+len(name))
    floor=Geometry(612+len(name))
    train=generator(g,floor,models)
    g.build(scene,mats)
    floor.build(scene,mats,floor_collection,"Floor · ")
    if train:
        targets=[obj for obj in scene.objects]
        train.build(scene,mats)
        pivot=bpy.data.objects.new("Train",None)
        scene.collection.objects.link(pivot)
        for obj in list(scene.objects):
            if obj!=pivot and obj not in targets: obj.parent=pivot
    camera_and_light(scene,name,*camera)
    for use_detail, suffix, tex, normal in (
        (False,"",small,small_normal),(True,"-ultra",large,large_normal)
    ):
        use_atlases(mats,tex,normal)
        for obj in scene.objects:
            obj.select_set(obj.type in {"MESH","EMPTY"} and (use_detail or not obj.get("ultra_detail")))
        bpy.ops.export_scene.gltf(filepath=str(OUTPUT/(name.lower()+suffix+".glb")),
                                 export_format="GLB", use_selection=True, use_active_scene=True,
                                 export_image_format="JPEG", export_jpeg_quality=87,
                                 export_vertex_color="ACTIVE")
use_atlases(mats,large,large_normal)
link_vertex_tints(mats)
bpy.context.window.scene=bpy.data.scenes["Rooftop"]
bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE))
