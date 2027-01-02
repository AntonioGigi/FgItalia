"""
Modelli 3D delle apparecchiature per "Progetta il tuo studio", costruiti con Blender.

    python3 -m venv .bl && .bl/bin/pip install bpy pillow numpy
    .bl/bin/python scripts/modelli/apparecchiature.py            # tutte
    .bl/bin/python scripts/modelli/apparecchiature.py magrex     # solo quelle indicate

Legge i ritagli in public/uploads/studio/<id>.webp e scrive public/modelli/<id>.glb. Metri veri; davanti = -Y (in glTF +Z);
la base poggia a quota 0. Quelle da tavolo poggiano sul carrello (carrello.glb), che è un file a parte.
Dove il produttore non dà le misure sono stimate dalle foto.
"""
import math, os, sys, tempfile
import warnings
warnings.filterwarnings('ignore', category=DeprecationWarning)
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw, ImageFilter, ImageFont

QUI = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
FOTO, FUORI, TMP = f'{QUI}/public/uploads/studio', f'{QUI}/public/modelli', tempfile.mkdtemp()
os.makedirs(FUORI, exist_ok=True)
rad = math.radians

# ——— immagini ———
def riempi(im):
    """Dietro i pixel trasparenti va il colore del bordo più vicino: senza, i contorni verrebbero bianchi"""
    im = im.convert('RGBA');
    a = np.asarray(im).astype(float); peso = (a[..., 3:] > 200).astype(float); acc = a[..., :3] * peso
    out = a[..., :3].copy(); manca = peso[..., 0] == 0
    for r in (2, 4, 8, 16, 32, 64, 128):
        def f(m):
            for asse in (0, 1):
                n = m.shape[asse]; s = np.cumsum(np.insert(m, 0, 0, asse), asse); k = np.arange(n)
                m = np.take(s, np.minimum(k + r + 1, n), asse) - np.take(s, np.maximum(k - r, 0), asse)
            return m / (2 * r + 1) ** 2
        p = f(peso[..., 0]); ok = manca & (p > 1e-6)
        for c in range(3):
            m = f(acc[..., c]); out[..., c][ok] = m[ok] / p[ok]
        manca &= ~ok
    al = a[..., 3:] / 255
    return Image.fromarray(np.where(al > .78, a[..., :3], out).clip(0, 255).astype('uint8'))

def foto(i): return Image.open(f'{FOTO}/{i}.webp').convert('RGBA')

def raddrizza(im, quad, l, h):
    """Porta un quadrilatero della foto (percentuali: alto sx, alto dx, basso dx, basso sx) su un rettangolo l×h pixel"""
    src = [(x * im.width / 100, y * im.height / 100) for x, y in quad]; dst = [(0, 0), (l, 0), (l, h), (0, h)]
    A, b = [], []
    for (X, Y), (x, y) in zip(src, dst):
        A += [[x, y, 1, 0, 0, 0, -X * x, -X * y], [0, 0, 0, x, y, 1, -Y * x, -Y * y]]; b += [X, Y]
    return riempi(im).transform((l, h), Image.PERSPECTIVE, np.linalg.solve(np.array(A, float), np.array(b, float)), Image.BICUBIC)

# ——— materiali ———
def lin(c):
    v = [int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in v] + [1]
# una foto ha già dentro la sua luce: nella stanza se ne aggiunge altra, quindi si parte più scuri
LUCE_FOTO = .8
scurisci = lambda im, k=LUCE_FOTO: im.convert('RGB').point(lambda v: 255 * (v / 255) ** 1.12 * k)
MATI = {}
def mat(colore='#ffffff', ruvido=.45, metallo=0., img=None, luce=0., vetro=0., foto_k=LUCE_FOTO):
    k = (colore, ruvido, metallo, id(img), luce, vetro)
    if k in MATI: return MATI[k]
    m = bpy.data.materials.new('m'); m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = lin(colore); p.inputs['Roughness'].default_value = ruvido; p.inputs['Metallic'].default_value = metallo
    if img is not None:
        f = f'{TMP}/t{len(MATI)}.png'; (img if luce else scurisci(img, foto_k)).convert('RGB').save(f)
        t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f)
        m.node_tree.links.new(t.outputs['Color'], p.inputs['Base Color'])
        if luce:
            m.node_tree.links.new(t.outputs['Color'], p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value = luce
    elif luce:
        p.inputs['Emission Color'].default_value = lin(colore); p.inputs['Emission Strength'].default_value = luce
    if vetro:
        p.inputs['Alpha'].default_value = 1 - vetro; m.surface_render_method = 'BLENDED'
    MATI[k] = m
    return m
BIANCO = lambda: mat('#eef0f1', .38); GRIGIO = lambda: mat('#9ea4aa', .45, .15); CHIARO = lambda: mat('#c9ced2', .42, .1); ANTRA = lambda: mat('#34383f', .42)
NERO = lambda: mat('#15171a', .4); CROMO = lambda: mat('#cfd4d8', .2, 1.); GOMMA = lambda: mat('#1b1d20', .8); BLU = lambda: mat('#18223a', .32); ACCIAIO = lambda: mat('#85898e', .42, .2)

# ——— solidi ———
def oggetto(bm, m, liscio=True, bisello=0, seg=3):
    me = bpy.data.meshes.new('o'); bm.normal_update(); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('o', me); bpy.context.collection.objects.link(o); me.materials.append(m)
    if bisello:
        b = o.modifiers.new('b', 'BEVEL'); b.width = bisello; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = rad(28); b.harden_normals = True
    if liscio:
        for f in me.polygons: f.use_smooth = True
        n = o.modifiers.new('n', 'WEIGHTED_NORMAL'); n.keep_sharp = True
        if not bisello: me.set_sharp_from_angle(angle=rad(35))
    return o
def metti(o, x=0, y=0, z=0, rx=0, ry=0, rz=0):
    o.matrix_world = Matrix.Translation((x, y, z)) @ Matrix.Rotation(rad(rz), 4, 'Z') @ Matrix.Rotation(rad(ry), 4, 'Y') @ Matrix.Rotation(rad(rx), 4, 'X') @ o.matrix_world
    return o
def scatola(m, l, p, h, x=0, y=0, z=0, r=.006, **g):
    """larga l, profonda p, alta h, base alla quota z"""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=(l, p, h), verts=bm.verts); bmesh.ops.translate(bm, vec=(0, 0, h / 2), verts=bm.verts)
    return metti(oggetto(bm, m, bisello=0 if r < .001 else min(r, l / 2.1, p / 2.1, h / 2.1), seg=2 if r < .005 else 3), x, y, z, **g)
def profilo(m, punti, l, x=0, r=.008):
    """profilo (y, z) visto di lato, esteso per la larghezza l"""
    bm = bmesh.new()
    a = [bm.verts.new((-l / 2, y, z)) for y, z in punti]; f = bm.faces.new(a)
    e = bmesh.ops.extrude_face_region(bm, geom=[f]); bmesh.ops.translate(bm, vec=(l, 0, 0), verts=[v for v in e['geom'] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return metti(oggetto(bm, m, bisello=r), x)
def cilindro(m, r, h, x=0, y=0, z=0, r2=None, lati=28, bis=0, **g):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=lati, radius1=r, radius2=r if r2 is None else r2, depth=h)
    bmesh.ops.translate(bm, vec=(0, 0, h / 2), verts=bm.verts)
    return metti(oggetto(bm, m, bisello=bis, seg=2), x, y, z, **g)
def sfera(m, r, x, y, z, s=(1, 1, 1)):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=16, radius=r); bmesh.ops.scale(bm, vec=s, verts=bm.verts)
    return metti(oggetto(bm, m), x, y, z)
def cavo(m, r, punti, giri=8):
    c = bpy.data.curves.new('c', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = 2; c.resolution_u = giri; c.use_fill_caps = True
    s = c.splines.new('NURBS'); s.points.add(len(punti) - 1); s.use_endpoint_u = True; s.order_u = min(4, len(punti))
    for q, v in zip(s.points, punti): q.co = (*v, 1)
    o = bpy.data.objects.new('c', c); bpy.context.collection.objects.link(o)
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
    n = bpy.data.objects.new('c', me); bpy.context.collection.objects.link(n); me.materials.clear(); me.materials.append(m)
    for f in me.polygons: f.use_smooth = True
    return n
def tubo(m, r, a, b): return cavo(m, r, [a, tuple((Vector(a) + Vector(b)) / 2), b], 1)
def cartello(m, tl, tr, br, bl):
    """rettangolo con l'immagine del materiale; i quattro vertici sono quelli visti da davanti"""
    bm = bmesh.new(); v = [bm.verts.new(p) for p in (bl, br, tr, tl)]; f = bm.faces.new(v); uv = bm.loops.layers.uv.new('UVMap')
    for l, c in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): l[uv].uv = c
    return oggetto(bm, m, liscio=False)
def pannello(m, l, y0, z0, y1, z1, x=0, su=.0012, inizio=0., fine=1.):
    """immagine appoggiata su un piano inclinato: da (y0, z0) in basso a (y1, z1) in alto; inizio/fine = parte coperta"""
    d = Vector((0, y1 - y0, z1 - z0)); n = Vector((0, d.z * -1, d.y)).normalized() * su
    if n.z < 0 and n.y > 0: n = -n
    a, b = Vector((x, y0, z0)) + d * inizio + n, Vector((x, y0, z0)) + d * fine + n
    s = Vector((l / 2, 0, 0))
    return cartello(m, b - s, b + s, a + s, a - s)

# ——— pezzi ricorrenti ———
def ruota(x, y, r=.042):
    cilindro(GOMMA(), r, .02, x - .021, y, r, ry=90, bis=.004); cilindro(GOMMA(), r, .02, x + .003, y, r, ry=90, bis=.004)
    cilindro(CHIARO(), r * .5, .05, x - .0245, y, r, ry=90); scatola(ANTRA(), .03, .05, .03, x, y + .004, r * 1.35, r=.01)
def impugnatura(m, testa, r, x, y, z, lungo=.13, rx=0, rz=0, rt=None, ht=.016):
    """manipolo: corpo affusolato e testa, sdraiato lungo y"""
    o = [cilindro(m, r * .8, lungo, r2=r, bis=.004), cilindro(testa, rt or r * 1.5, ht, z=lungo, bis=.003), cilindro(NERO(), r * .45, .03, z=-.028, r2=r * .75)]
    for q in o: metti(q, x, y, z, rx=90 + rx, rz=rz)
def emergenza(x, y, z):
    sfera(NERO(), .03, x, y, z + .022, (1, 1, .75)); cilindro(mat('#f0c81e', .4), .02, .008, x, y, z + .04); cilindro(mat('#d4231f', .35), .014, .012, x, y, z + .046); cilindro(mat('#d4231f', .35), .021, .011, x, y, z + .056, bis=.004)
def fascia(x, y, z, colore='#1f5d48'):
    """fascia con i solenoidi per la magnetoterapia, arrotolata"""
    bm = bmesh.new(); n = 60; vs = []
    for i in range(n + 1):
        t = i / n; a = t * 4.4 * math.pi; r = .032 + .007 * a / math.pi
        vs.append([bm.verts.new((r * math.cos(a), r * math.sin(a), h)) for h in (0, .085)])
    for a, b in zip(vs, vs[1:]): bm.faces.new((a[0], b[0], b[1], a[1]))
    o = oggetto(bm, mat(colore, .85), liscio=False); s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = .005
    for f in o.data.polygons: f.use_smooth = True
    metti(o, x, y, z)
def elettrodi(x, y, z, colore='#e9c832'):
    for k, (dx, dy, rz) in enumerate(((0, 0, 12), (.012, .012, -14), (-.05, .045, 35))): scatola(mat(colore, .9), .062, .055, .006, x + dx, y + dy, z + k * .0065 * (k < 2), r=.002, rz=rz)
def accessorio(tipo, x, y, z=0.):
    if tipo == 'laser':
        scatola(ANTRA(), .05, .07, .02, x, y + .03, z, r=.006); impugnatura(NERO(), CROMO(), .014, x, y + .085, z + .034, .12, rt=.012, ht=.022)
        cavo(NERO(), .0028, [(x, y + .11, z + .034), (x, y + .16, z + .03), (x - .05, y + .17, z + .004), (x - .12, y + .12, z + .004)])
    elif tipo == 'ultrasuoni':
        scatola(CHIARO(), .055, .06, .018, x, y + .03, z, r=.006); impugnatura(BIANCO(), CROMO(), .015, x, y + .08, z + .034, .1, rt=.022, ht=.02)
        cavo(CHIARO(), .003, [(x, y + .1, z + .034), (x, y + .16, z + .03), (x - .05, y + .17, z + .004), (x - .12, y + .12, z + .004)])
    elif tipo == 'magneti': fascia(x, y, z)
    elif tipo == 'elettrodi': elettrodi(x, y, z)
    elif tipo == 'tecar':
        for d in (0, .062): cilindro(NERO(), .012, .075, x, y + d, z, r2=.015, bis=.003); cilindro(CROMO() if d else NERO(), .024, .011, x, y + d, z + .075, bis=.002)
    elif tipo == 'emergenza':
        emergenza(x, y, z); cavo(NERO(), .003, [(x, y + .02, z + .015), (x - .03, y + .09, z + .005), (x - .1, y + .1, z + .005)])

# ——— 1. dispositivi fotografati di fronte: la sagoma vera, con lo spessore vero ———
def contorno(im, n=120):
    a = np.asarray(im.split()[3].filter(ImageFilter.MedianFilter(5))) > 140; h, l = a.shape; cx, cy = l / 2, h / 2; r = []
    for i in range(n):
        t = 2 * math.pi * i / n; c, s = math.cos(t), math.sin(t); d = max(l, h)
        while d > 5 and not (0 <= int(cx + c * d) < l and 0 <= int(cy + s * d) < h and a[int(cy + s * d), int(cx + c * d)]): d -= .5
        r.append(d)
    r = np.array(r); r = np.median([np.roll(r, k) for k in (-1, 0, 1)], 0); r = sum(np.roll(r, k) * p for k, p in ((-1, .25), (0, .5), (1, .25))) - 1.5
    return [(cx + math.cos(2 * math.pi * i / n) * r[i], cy + math.sin(2 * math.pi * i / n) * r[i]) for i in range(n)]
def rilievo(im, alto, spesso, inclina=62, bordo=.006, fianco=None, pt=None):
    """estrude la sagoma; davanti c'è la foto. inclina = gradi dal piano d'appoggio"""
    k = alto / im.height; pt = pt or contorno(im); pieno = riempi(im); mf = mat(ruvido=.4, img=pieno, foto_k=.92)
    if not fianco:
        q = np.array([pieno.getpixel((min(im.width - 1, max(0, int(x * .96 + im.width * .02))), min(im.height - 1, max(0, int(y * .96 + im.height * .02))))) for x, y in pt]); fianco = '#%02x%02x%02x' % tuple(int(255 * (v / 255) ** 1.12 * .92) for v in np.median(q, 0))
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap'); giri = []
    for dentro, y in ((bordo * 1.4, 0), (bordo * .45, bordo * .25), (0, bordo), (0, spesso - bordo), (bordo, spesso)):
        g = []
        for x, yy in pt:
            v = Vector(((x - im.width / 2) * k, (im.height / 2 - yy) * k)); v -= v.normalized() * dentro
            g.append(bm.verts.new((v.x, y, v.y)))
        giri.append(g)
    n = len(pt); facce = [(bm.faces.new(giri[0]), 0), (bm.faces.new(giri[-1]), 1)]
    for j, (a, b) in enumerate(zip(giri, giri[1:])):
        for i in range(n): facce.append((bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i])), 0 if j < 2 else 1))
    for f, m in facce:
        f.material_index = m
        for l in f.loops: l[uv].uv = (l.vert.co.x / (im.width * k) + .5, l.vert.co.z / alto + .5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o = oggetto(bm, mf); o.data.materials.append(mat(fianco, .45)); o.data.set_sharp_from_angle(angle=rad(50))
    # si appoggia sul bordo in basso e si inclina all'indietro
    metti(o, 0, 0, alto / 2); metti(o, 0, 0, 0, rx=-(90 - inclina)); return o
def base(spesso, inclina): return math.cos(rad(inclina)) * spesso + .001
def frontale(i, alto, spesso, acc=None, da=None, inclina=58, supporto=True):
    im = foto(da or i); im = im.crop(im.split()[3].point(lambda v: 255 * (v > 140)).getbbox()); l = alto * im.width / im.height
    y = -.06; z = base(spesso, inclina); metti(rilievo(im, alto, spesso, inclina), 0, y, z)
    if supporto:
        c, s = math.cos(rad(inclina)), math.sin(rad(inclina)); f = lambda t, g=0: (y + c * alto * t + s * (spesso + g), z + s * alto * t - c * (spesso + g))
        a, b = f(.12), f(.62); profilo(ANTRA(), [(a[0], max(.002, a[1])), b, (b[0] + .012, b[1]), (b[0] + .045, .002), (a[0], .002)], l * .5, r=.004)
    if acc: accessorio(acc, l / 2 + .055, y + .02)

# ——— 2. console EME con il pannello inclinato e i piedini ———
VOLTO = {}
def volto_eme():
    return VOLTO.setdefault('v', mat(ruvido=.3, img=raddrizza(foto('ultrasonic-1300'), [(16.8, 6.5), (62.6, -4), (76.5, 42), (28.5, 56)], 520, 340)))
def coperchio(l, p, z, dietro=.1, davanti=.03, volto=None, arco=.022):
    """guscio antracite che scende verso chi lavora, con il bordo dietro ad arco"""
    n = 16; prof = lambda x: [(-p / 2 + .01, z), (-p / 2, z + .008), (-p / 2, z + davanti * .7), (-p / 2 + .014, z + davanti), *[(y, alza(x, y)) for y in Y], (p / 2 - .012, alza(x, p / 2 - .03) - .005), (p / 2, alza(x, p / 2 - .03) - .022), (p / 2, z)]
    Y = [-p / 2 + .014 + (p - .044) * k / 8 for k in range(1, 9)]
    def alza(x, y):
        s = (y + p / 2 - .014) / (p - .044); cima = dietro - arco * (2 * x / l) ** 2
        return z + davanti + (cima - davanti) * (s + .18 * s * (1 - s))
    bm = bmesh.new(); xs = [-l / 2 + l * k / n for k in range(n + 1)]; g = [[bm.verts.new((x, y, h)) for y, h in prof(x)] for x in xs]; m = len(g[0])
    for a, b in zip(g, g[1:]):
        for k in range(m): bm.faces.new((a[k], a[(k + 1) % m], b[(k + 1) % m], b[k]))
    bm.faces.new(g[0]); bm.faces.new(g[-1][::-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); oggetto(bm, ANTRA(), bisello=.007)
    # mascherina: una griglia appoggiata sulla curva
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap'); nu, nv = 14, 8; lm = l * .86; y0, y1 = -p / 2 + .045, p / 2 - .042; v = {}
    for i in range(nu + 1):
        for j in range(nv + 1): x, y = -lm / 2 + lm * i / nu, y0 + (y1 - y0) * j / nv; v[i, j] = bm.verts.new((x * (1 - .05 * j / nv), y, alza(x, y) + .0035))
    for i in range(nu):
        for j in range(nv):
            f = bm.faces.new((v[i, j], v[i + 1, j], v[i + 1, j + 1], v[i, j + 1]))
            for q, (a, b) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))): q[uv].uv = (a / nu, b / nv)
    oggetto(bm, volto or volto_eme())
def console(sonde=(), rosso=False, tamponi=0, fibra=False):
    l, p = .38, .32
    for x in (-1, 1):
        for y in (-1, 1): cilindro(ACCIAIO(), .019, .075, x * (l / 2 - .028), y * (p / 2 - .028), 0, bis=.003); cilindro(GOMMA(), .0195, .005, x * (l / 2 - .028), y * (p / 2 - .028), 0)
    scatola(ACCIAIO(), l - .065, p - .06, .06, 0, 0, .014, r=.004); scatola(mat('#8b8f94', .45, .15), .15, .004, .038, .07, -p / 2 + .029, .024, r=.001)
    for x in (-1, 1): [scatola(ANTRA(), .002, .004, .032, x * (l / 2 - .0322), -.03 + k * .012, .028, r=.0006) for k in range(6)]
    coperchio(l, p, .072)
    for k in range(3):
        cilindro(NERO(), .006, .012, .04 + k * .03, -p / 2 + .024, .046, rx=90)
    cavo(CHIARO(), .003, [(.07, -p / 2 + .01, .046), (.07, -p / 2 - .03, .04), (.16, -p / 2 - .02, .003), (l / 2 + .03, -.04, .003), (l / 2 + .03, .06, .06)])
    for lato in sonde:
        x = lato * (l / 2 + .022); scatola(ANTRA(), .05, .05, .02, x, .02, .115, r=.006); impugnatura(BIANCO(), CROMO(), .016, x, .06, .15, .1, rt=.024, ht=.022)
    if rosso: cilindro(mat('#d4231f', .35), .013, .016, .15, -p / 2 + .024, .05, rx=90, bis=.003)
    if fibra:
        cilindro(CROMO(), .006, .1, .13, .06, .15, rx=-12); cilindro(NERO(), .012, .02, .13, .06, .14, rx=-12); cavo(BIANCO(), .0025, [(.13, .08, .25), (.14, .1, .33), (.24, .08, .3), (.25, .02, .1), (.2, -.12, .02), (.1, -.18, .04)])
    for k in range(tamponi): scatola(mat('#e9c832', .9), .06, .055, .006, -.13 + (k % 4) * .068, -p / 2 - .05 - (k // 4) * .05, 0, r=.002, rz=(k * 37) % 40 - 20)

def combimed4000():
    l, p = .37, .32; g = BIANCO()
    for x in (-1, 1):
        for y in (-1, 1): cilindro(g, .021, .06, x * (l / 2 - .035), y * (p / 2 - .035), 0, bis=.003)
    scatola(g, l - .06, p - .05, .06, 0, 0, .015, r=.004); a, b = (-p / 2 + .012, .1), (p / 2 - .03, .17)
    profilo(g, [(-p / 2, .062), (-p / 2, .088), a, b, (p / 2, .15), (p / 2, .062)], l, r=.012)
    pannello(mat(ruvido=.3, img=raddrizza(foto('combimed-4000'), [(23, 3.5), (78.5, 12), (69, 48.5), (10.5, 35.5)], 520, 320)), l * .86, *a, *b, inizio=.12, fine=.93, su=.002)
    for k in range(2): cilindro(NERO(), .007, .01, .03 + k * .04, -p / 2 + .024, .045, rx=90); cavo(BIANCO(), .003, [(.03 + k * .04, -p / 2 + .01, .045), (.03 + k * .04, -p / 2 - .04, .03), (.12, -p / 2 - .03 - k * .02, .004), (l / 2 + .03, -.05, .004), (l / 2 + .03, .02 + k * .07, .09)])
    for k in range(2): impugnatura(g, CROMO(), .017, l / 2 + .03, .02 + k * .07, .15, .1, rx=-60, rt=.022, ht=.03)

# ——— 3. serie Medi: scatola bianca a cuneo ———
def medi(acc=None, da='medi-et2', l=.28, p=.31, h=.16):
    g = BIANCO(); a, b = (-p / 2 + .03, .062), (p / 2 - .05, h)
    profilo(mat('#dcdedd', .5), [(-p / 2 + .003, 0), (-p / 2 + .003, .022), (p / 2 - .003, .022), (p / 2 - .003, 0)], l - .006, r=.003)
    profilo(g, [(-p / 2, .018), (-p / 2, .05), a, b, (p / 2, h - .012), (p / 2, .018)], l, r=.014)
    q = {'medi-et2': [(8.5, 29), (37.5, 20.5), (70.5, 62.5), (36.5, 76.5)], 'medi-laser-lllt': [(13, 11), (49.5, 1.5), (87, 49), (52, 69)]}[da]
    pannello(mat(ruvido=.35, img=raddrizza(foto(da), q, 360, 420)), l * .8, *a, *b, inizio=.05, fine=.94, su=.0016)
    if acc: accessorio(acc, l / 2 + .05, -.02)

# ——— 4. serie blu notte ———
def notte(da, quad, tipo):
    l, p, h = .4, .48, .225; a, b = (-p / 2 + .045, .108), (p / 2 - .07, h - .004)
    profilo(BLU(), [(-p / 2 + .012, .012), (-p / 2, .03), (-p / 2 + .004, .078), a, b, (p / 2 - .03, h), (p / 2 - .004, h - .03), (p / 2, .012)], l - .05, r=.014)
    # fianchi bianchi che avvolgono il corpo, con le prese d'aria
    for x in (-1, 1):
        profilo(mat('#dcdbe2', .35), [(-p / 2 + .05, .006), (-p / 2 + .032, .03), (-p / 2 + .075, .098), (p / 2 - .075, h - .016), (p / 2 - .02, h - .03), (p / 2 - .004, .09), (p / 2 - .004, .006)], .036, x * (l / 2 - .018), r=.012)
        for k in range(9): scatola(NERO(), .002, .06 + .004 * k, .0035, x * (l / 2 + .0004), .1 - .003 * k, .085 + k * .011, r=.0006, rx=14)
    pannello(mat(ruvido=.22, img=raddrizza(foto(da), quad, 480, 620)), l - .082, *a, *b, inizio=.02, fine=.97, su=.0016)
    scatola(NERO(), .15, .006, .05, -.05, -p / 2 + .001, .024, r=.002); scatola(NERO(), .24, .03, .012, 0, p / 2 - .035, h - .004, r=.005)
    x = l / 2 + .03
    if tipo == 'laser':
        cilindro(mat('#d4231f', .35), .016, .018, -.11, -p / 2, .065, rx=90, bis=.004); scatola(NERO(), .03, .04, .03, x - .008, .06, .14, r=.006)
        cilindro(CROMO(), .009, .13, x + .006, .02, .1, rx=-24, bis=.002); cilindro(mat('#d8b21a', .4), .013, .035, x + .006, .078, .212, rx=-24); cilindro(CROMO(), .015, .028, x + .006, .094, .248, rx=-24, bis=.003)
        cavo(NERO(), .0035, [(x + .006, .015, .095), (x, -.05, .02), (x, -.18, .004), (.12, -p / 2 - .05, .004), (0, -p / 2 - .05, .02), (-.03, -p / 2, .062)])
    elif tipo == 'urto':
        scatola(BLU(), .035, .05, .05, x - .006, .06, .13, r=.01); cilindro(BLU(), .026, .07, x + .016, .05, .15, rx=-8, bis=.008); cilindro(CHIARO(), .019, .11, x + .02, .035, .05, rx=-8, bis=.004); cilindro(CROMO(), .015, .024, x + .02, .031, .026, rx=-8)
        cavo(NERO(), .005, [(x + .016, .06, .22), (x + .03, .09, .27), (x + .05, 0, .1), (x + .02, -.2, .005), (.06, -p / 2 - .05, .005), (-.06, -p / 2, .06)])
    else:
        for k in range(3): cilindro(CROMO(), .011, .012, -.1 + k * .05, -p / 2, .062, rx=90); cavo(NERO(), .003, [(-.1 + k * .05, -p / 2 - .01, .062), (-.1 + k * .05, -p / 2 - .05, .04), (.1, -p / 2 - .04 - .01 * k, .004), (x, -.1, .004), (x + .01, .02 + k * .004, .06)])
        impugnatura(NERO(), NERO(), .017, x + .005, .1, .1, .12, rt=.032, ht=.014)

# ——— 5. Physioled ———
def physioled(i, acc):
    l, p, h = .38, .2, .21; g = mat('#e6e8ea', .32); a, b = (-p / 2 + .004, .012), (-p / 2 + .04, h - .012)
    profilo(g, [(-p / 2, 0), a, b, (-p / 2 + .06, h), (p / 2 - .05, h - .012), (p / 2, h * .6), (p / 2, 0)], l, r=.014)
    im = riempi(foto(i)); f = foto(i); w = Image.new('RGBA', f.size, '#e6e8ea'); w.alpha_composite(f)
    pannello(mat(ruvido=.3, img=raddrizza(w, [(11.5, 7), (97.5, 7), (97.5, 94.5), (11.5, 94.5)], 640, 340)), l - .022, *a, *b, inizio=.03, fine=.97, su=.0016)
    profilo(ANTRA(), [(-p / 2 + .05, h - .004), (-p / 2 + .06, h + .004), (p / 2 - .05, h - .006), (p / 2 - .04, h - .02)], l * .92, r=.003)
    if acc: accessorio(acc, l / 2 + .05, -.03)

# ——— 6. carrelli EME ———
def carrello_eme(volto=None, blu=False):
    l, p, h = .44, .42, .9; g, sc = mat('#8f9398', .45, .15), mat('#787c82', .5, .1)
    for x in (-1, 1):
        for y in (-1, 1): ruota(x * (l / 2 - .035), y * (p / 2 - .035), .034)
    scatola(g, l + .03, p + .02, .045, z=.07, r=.014); profilo(g, [(-p / 2 + .02, .11), (-p / 2 + .05, .135), (p / 2 - .05, .135), (p / 2 - .02, .11)], l - .03, r=.004)
    for x in (-1, 1):
        for y in (-1, 1): scatola(g, .05, .06, h - .15, x * (l / 2 - .05), y * (p / 2 - .085) + .01, .13, r=.018)
        scatola(sc, .02, p - .2, h - .17, x * (l / 2 - .062), .01, .13, r=.002)
        for k in range(8): scatola(NERO(), .002, .05, .004, x * (l / 2 - .0515), .06, .5 + k * .009, r=.0005)
    scatola(mat('#5a5e64', .6), l - .12, .02, h - .15, 0, p / 2 - .09, .13, r=.003); scatola(sc, l - .13, .02, .45, 0, -p / 2 + .085, .13, r=.003)
    scatola(g, l - .1, p - .03, .016, 0, -.03, .585, r=.006); scatola(g, l - .05, p - .06, .02, 0, 0, h - .03, r=.004)
    if blu:
        im = Image.new('RGB', (520, 340), '#1d3f6e'); d = ImageDraw.Draw(im); d.rounded_rectangle((150, 40, 370, 200), 10, fill='#0a0d14'); d.rectangle((165, 55, 355, 185), fill='#1c2a3a'); d.ellipse((420, 200, 480, 260), fill='#15181d'); d.rectangle((110, 14, 410, 24), fill='#e8edf2')
        volto = mat(ruvido=.3, img=im)
    coperchio(l + .03, p + .01, h - .01, volto=volto)
def pr999():
    carrello_eme(blu=True); m = GRIGIO(); x, y = -.17, .17
    cilindro(m, .017, .75, x, y, .9); sfera(GRIGIO(), .036, x, y, 1.66); cilindro(NERO(), .012, .06, x + .02, y, 1.66, ry=90)
    tubo(m, .016, (x, y, 1.66), (x - .3, y - .22, 1.83)); o = [scatola(GRIGIO(), .34, .19, .04, r=.018), scatola(GRIGIO(), .22, .15, .025, x=.03, z=.035, r=.012), scatola(NERO(), .24, .13, .006, z=-.004, r=.002), scatola(NERO(), .27, .02, .01, z=.047, r=.004)]
    for q in o: metti(q, x - .4, y - .29, 1.8, ry=-8, rz=36)
def radarmed():
    carrello_eme(); m = GRIGIO(); x, y = -.27, .1
    scatola(GRIGIO(), .05, .07, .16, x, y, .74, r=.01); cilindro(m, .017, .82, x, y, .78); sfera(GRIGIO(), .028, x, y, 1.18); sfera(GRIGIO(), .028, x, y, 1.6)
    cilindro(GRIGIO(), .085, .07, x - .02, y - .1, 1.68, rx=68, bis=.02); cilindro(mat('#b4b8bc', .4), .078, .01, x - .02, y - .165, 1.707, rx=68, bis=.004); tubo(m, .012, (x, y, 1.6), (x - .02, y - .08, 1.68))
    cavo(NERO(), .008, [(x, y - .03, 1.7), (x + .1, y + .12, 1.75), (x - .08, y + .2, 1.2), (x - .14, y + .1, .6), (x - .06, y + .04, .42), (x + .06, y + .02, .42)])

# ——— 7. Winback ———
def winback(quattro):
    g, m = BIANCO(), mat('#4a4644', .5)
    for x in (-1, 1):
        for y in (-1, 1): ruota(x * .2, y * .18, .05)
    profilo(g, [(-.24, .1), (-.2, .15), (-.06, .2), (.06, .2), (.2, .15), (.24, .1), (.2, .09), (-.2, .09)], .3, r=.012)
    for x in (-1, 1): scatola(g, .12, .42, .035, x * .18, 0, .1, r=.014)
    im = Image.new('RGB', (600, 110), '#eef0f1'); d = ImageDraw.Draw(im); f = ImageFont.load_default(72); d.text((300, 52), 'WINBACK', '#b9bfc4', f, anchor='mm')
    pannello(mat(ruvido=.4, img=im), .26, -.2, .15, -.06, .2, inizio=.12, fine=.75, su=.003)
    scatola(g, .37, .36, .44, z=.21, r=.018)
    for z in (.24, .425): scatola(g, .33, .012, .165, 0, -.182, z, r=.005); profilo(CHIARO(), [(-.186, z + .1), (-.222, z + .108), (-.222, z + .116), (-.186, z + .122)], .24, r=.003)
    scatola(NERO(), .34, .33, .055, z=.652, r=.006); scatola(m, .06, .05, .62, 0, .12, .7, r=.008)
    # ripiano trasparente e corpo macchina
    scatola(mat('#dfe5e8', .1, vetro=.55), .42, .38, .012, 0, -.02, .905, r=.005)
    lar = .4 if quattro else .34
    profilo(g, [(-.2, .925), (-.2, .955), (-.05, 1.04), (.1, 1.07), (.15, 1.05), (.15, .925)], lar, r=.022); profilo(CHIARO(), [(-.206, .93), (-.206, .955), (-.05, 1.047), (.02, 1.06), (.02, .93)], lar * .5, r=.012)
    im = Image.new('RGB', (320, 220), '#0b1220'); d = ImageDraw.Draw(im)
    for k, c in enumerate(('#2f7fd0', '#e08a30', '#3aa87a')): d.rounded_rectangle((18 + k * 98, 60, 104 + k * 98, 160), 12, fill=c)
    d.text((160, 30), 'BACK 4 TX' if quattro else 'BACK 3 TX', '#dfe8f2', ImageFont.load_default(24), anchor='mm'); d.rectangle((18, 180, 300, 196), fill='#26354a')
    pannello(mat(ruvido=.12, img=im, luce=.55), lar * .44, -.2, .957, -.05, 1.047, inizio=.12, fine=.98, su=.004)
    # barra con i manipoli
    scatola(g, .44, .05, .035, 0, .1, 1.24, r=.01); scatola(g, .1, .012, .2, 0, .11, 1.27, r=.003)
    for x in ((-.18, -.09, .16) if quattro else (-.18, .17)):
        cilindro(NERO(), .02, .08, x, .075, 1.262, r2=.026, bis=.004); cilindro(BIANCO(), .03, .05, x, .1, 1.362, rx=82, bis=.006); cilindro(NERO(), .047, .026, x, .055, 1.368, rx=82, bis=.006); cavo(NERO(), .0035, [(x, .07, 1.262), (x * 1.15, .03, 1.17), (x * 1.1, .03, 1.1), (x * .6, .12, 1.03)])
def magrex():
    g = BIANCO()
    for x in (-1, 1):
        for y in (-1, 1): ruota(x * .14, y * .2, .045)
    scatola(NERO(), .36, .5, .02, z=.095, r=.008); scatola(g, .38, .52, .62, z=.11, r=.03); scatola(mat('#2e6fc0', .4), .384, .524, .006, z=.728, r=.002)
    profilo(NERO(), [(-.265, .735), (-.265, .78), (-.1, .81), (-.06, .865), (.14, .865), (.265, .82), (.265, .735)], .39, r=.016); scatola(CHIARO(), .17, .012, .03, 0, -.262, .68, r=.004)
    im = Image.new('RGB', (900, 200), '#eef0f1'); ImageDraw.Draw(im).text((450, 100), 'Mag Rex', '#9aa1a8', ImageFont.load_default(150), anchor='mm'); im = im.rotate(-90, expand=True)
    cartello(mat(ruvido=.4, img=im), (.05, -.2612, .47), (.15, -.2612, .47), (.15, -.2612, .13), (.05, -.2612, .13))
    im = Image.new('RGB', (300, 120), '#0c1524'); d = ImageDraw.Draw(im); d.text((150, 50), 'MagRex', '#cfe2f6', ImageFont.load_default(36), anchor='mm'); d.rectangle((60, 85, 240, 95), fill='#3a7fc8')
    pannello(mat(ruvido=.12, img=im, luce=.5), .2, -.1, .812, -.06, .865, inizio=.08, fine=.95, su=.004)
    x, y = .08, .16; p1, p2, p3 = (x, y, 1.36), (-.04, .02, 1.42), (-.2, -.14, 1.18)
    cilindro(g, .024, .1, x, y, .85); tubo(g, .022, (x, y, .93), p1); tubo(g, .022, p1, p2); tubo(g, .018, p2, p3)
    for q in ((x, y, .95), p1, p2, p3): cilindro(CHIARO(), .032, .06, q[0] - .03, q[1], q[2], ry=90, bis=.006)
    sfera(g, .105, -.24, -.2, 1.22, (1.15, .45, .85)); cilindro(CHIARO(), .03, .05, -.22, -.15, 1.19, rx=90, bis=.004); cilindro(g, .018, .13, -.235, -.17, 1.02, bis=.004)
    cavo(NERO(), .014, [(-.235, -.17, 1.02), (-.25, -.16, .85), (-.29, -.12, .45), (-.27, -.02, .3), (-.24, .05, .5), (-.24, .08, .84), (-.12, .08, .83)])

# ——— 8. Medispec, DiaCare 7000, Shockwave, Vacuumed ———
def medispec(i, quad, punta):
    l, p = .3, .3; g = mat('#9aa6ab', .5); a, b = (-p / 2 + .002, .17), (p / 2 - .05, .3)
    profilo(g, [(-p / 2 + .03, 0), (-p / 2 + .02, .13), (-p / 2, .165), a, b, (p / 2 - .02, .29), (p / 2 - .01, 0)], l - .02, r=.006)
    im = Image.new('RGB', (600, 200), '#9aa6ab'); d = ImageDraw.Draw(im)
    for r in range(6):
        for c in range(26): d.ellipse((40 + c * 20 + (r % 2) * 10, 45 + r * 20, 47 + c * 20 + (r % 2) * 10, 52 + r * 20), fill='#2b3033')
    pannello(mat(ruvido=.5, img=im), l - .05, -p / 2 + .03, 0, -p / 2 + .02, .13, inizio=.08, fine=.92, su=.0015)
    profilo(NERO(), [(a[0] - .004, a[1]), (a[0] - .004, a[1] + .01), (b[0], b[1] + .01), (b[0], b[1])], l, r=.003)
    pannello(mat(ruvido=.15, img=raddrizza(foto(i), quad, 520, 500)), l - .008, a[0], a[1] + .01, b[0], b[1] + .01, su=.0015, inizio=.02, fine=.98)
    cilindro(CROMO(), .014, .016, .09, -p / 2 + .024, .055, rx=90, bis=.003); cavo(BIANCO(), .005, [(.09, -p / 2, .055), (.09, -p / 2 - .06, .05), (0, -p / 2 - .07, .006), (-l / 2 - .05, -.1, .006), (-l / 2 - .06, .08, .1), (.05, .16, .3), (.03, .13, .33)])
    metti(cilindro(mat('#cfdadd', .4), .024, .13, bis=.005), .03, .115, .325, ry=-90); metti(cilindro(mat(punta, .4), .031, .045, bis=.01), -.1, .115, .325, ry=-90)
def radialspec():
    l, p = .24, .22; g = mat('#26282b', .55); a, b = (-p / 2, .012), (-p / 2 + .05, .14)
    profilo(g, [(-p / 2 + .004, 0), a, b, (-p / 2 + .09, .14), (p / 2, .05), (p / 2, 0)], l, r=.004)
    pannello(mat(ruvido=.12, img=raddrizza(foto('radialspec-neo'), [(13.5, 2), (49.5, 11), (39.5, 79.5), (1, 62)], 480, 300)), l - .006, *a, *b, su=.0015, inizio=.02, fine=.98)
    x = l / 2 + .055
    metti(cilindro(g, .024, .17, r2=.02, bis=.004), x, .08, .026, rx=90); metti(cilindro(NERO(), .026, .03, bis=.003), x, -.085, .026, rx=90); metti(cilindro(mat('#2a2fa8', .35), .019, .028, r2=.014, bis=.004), x, -.113, .026, rx=90)
    cavo(CHIARO(), .004, [(x, .08, .026), (x, .15, .02), (.05, .17, .01), (.02, p / 2, .03)])
def diacare7000():
    im = foto('diacare-7000'); im = im.crop((0, 0, im.width, int(im.height * .97))); alto = .515 * im.height / im.width
    pt = [(x * im.width / 100, y * im.height / 100) for x, y in ((13, 1), (50, 0), (87, 1), (90, 8), (93, 30), (99, 56), (99.5, 86), (94, 93), (75, 99), (50, 100), (25, 99), (6, 93), (.5, 86), (1, 56), (7, 30), (10, 8))][::-1]
    metti(rilievo(im, alto, .1, 52, .01, '#53585e', pt), 0, -.12, base(.1, 52)); profilo(mat('#53585e', .4), [(-.02, .002), (.06, .16), (.15, .15), (.16, .002)], .4, r=.01)
def shockwave():
    l, p, h = .43, .32, .13; im = foto('shockwave-2000-med-line'); scatola(BIANCO(), l, p, h, z=.02, r=.012)
    for x in (-1, 1):
        for y in (-1, 1): cilindro(GOMMA(), .016, .022, x * .17, y * .12, 0)
    f = -p / 2 - .0012; cartello(mat(ruvido=.35, img=raddrizza(im, [(3, 53), (80, 53), (79, 91), (3, 91)], 620, 200)), (-l / 2 + .012, f, h + .012), (l / 2 - .012, f, h + .012), (l / 2 - .012, f, .03), (-l / 2 + .012, f, .03))
    metti(scatola(NERO(), .245, .009, .17, r=.004), -.03, .01, .165, rx=-14); scatola(CHIARO(), .1, .07, .02, -.03, .03, h + .02, r=.004)
    c, s = math.cos(rad(14)), math.sin(rad(14)); q = lambda x, z: (x - .03, .01 + s * z - c * .0055, .165 + c * z)
    cartello(mat(ruvido=.1, img=raddrizza(im, [(21.3, 2), (60.8, 2), (60.8, 40.5), (21.3, 40.5)], 480, 330), luce=.5), q(-.114, .162), q(.114, .162), q(.114, .008), q(-.114, .008))
    x = l / 2 + .03; scatola(NERO(), .05, .07, .07, x - .006, -.02, .05, r=.01); cilindro(BIANCO(), .03, .1, x + .01, -.02, .115, rx=16, bis=.012); cilindro(CROMO(), .017, .026, x + .01, -.045, .21, rx=16); cavo(ANTRA(), .008, [(x + .01, 0, .1), (x + .05, .03, .06), (x + .05, .1, .008), (x, .18, .008), (.1, .19, .05), (.1, .155, .07)])
def vacuumed():
    l, p, h = .31, .3, .11; im = foto('vacuumed')
    for x in (-1, 1):
        for y in (-1, 1): cilindro(ACCIAIO(), .02, h + .032, x * (l / 2 - .012), y * (p / 2 - .012), 0, bis=.003); cilindro(ANTRA(), .0205, .004, x * (l / 2 - .012), y * (p / 2 - .012), h + .018)
    scatola(mat('#7d7f80', .5, .2), l - .02, p - .02, h, z=.02, r=.004); f = -p / 2 + .0085
    im = Image.new('RGB', (620, 230), '#c3c8cc'); d = ImageDraw.Draw(im); d.rectangle((400, 0, 620, 230), fill='#8fbcd8'); d.text((60, 30), 'EME', '#20304a', ImageFont.load_default(34), anchor='mm')
    for cx in (130, 300):
        for k in range(11):
            t = rad(150 + k * 24); d.rectangle((cx + 72 * math.cos(t) - 4, 130 + 72 * math.sin(t) - 4, cx + 72 * math.cos(t) + 4, 130 + 72 * math.sin(t) + 4), fill='#23282e')
    lx, a, b = l / 2 - .036, .027, h + .013; cartello(mat(ruvido=.35, img=im), (-lx, f, b), (lx, f, b), (lx, f, a), (-lx, f, a))
    for cx in (130, 300): cilindro(NERO(), .021, .018, -lx + 2 * lx * cx / 620, f, a + (b - a) * .43, rx=90, bis=.003)
    for k in range(4):
        c = ('#c22a2a', '#2a4fb0')[k % 2]; x = .055 + (k % 2) * .03; z = .055 + (k // 2) * .03; cilindro(mat(c, .4), .007, .02, x, f, z, rx=90); X = -.13 + k * .085
        cavo(CHIARO(), .003, [(x, f - .02, z), (x, f - .06, z), (x + .02 * k, -p / 2 - .05, .006), (X, -p / 2 - .04, .02), (X, -p / 2 - .06, .045)]); cilindro(mat('#4b4a4c', .7), .032, .024, X, -p / 2 - .065, 0, r2=.014, bis=.003); cilindro(mat('#4b4a4c', .7), .01, .02, X, -p / 2 - .065, .024)

# ——— quelle senza foto: forma giusta, nessun marchio inventato ———
def generico(alto, largo, colore):
    im = Image.new('RGBA', (300, int(300 * alto / largo))); d = ImageDraw.Draw(im); H = im.height; d.rounded_rectangle((2, 2, 297, H - 3), 46, fill='#eef0f1'); d.rounded_rectangle((38, int(H * .1), 262, int(H * .38)), 14, fill='#1b2430'); d.rounded_rectangle((50, int(H * .12), 250, int(H * .36)), 8, fill='#9cc9dd')
    for r in range(2):
        for c in range(4): d.rounded_rectangle((42 + c * 56, int(H * (.47 + r * .09)), 86 + c * 56, int(H * (.47 + r * .09)) + 26), 8, fill=colore)
    d.ellipse((90, int(H * .7), 210, int(H * .7) + 100), fill=colore); d.ellipse((125, int(H * .7) + 28, 175, int(H * .7) + 74), fill='#eef0f1'); return im
def senza_foto(alto, largo, spesso, colore, acc):
    y = -.06; z = base(spesso, 58); metti(rilievo(generico(alto, largo, colore), alto, spesso, 58), 0, y, z); c, s = math.cos(rad(58)), math.sin(rad(58))
    a, b = (y + c * alto * .12 + s * spesso, z + s * alto * .12 - c * spesso), (y + c * alto * .62 + s * spesso, z + s * alto * .62 - c * spesso)
    profilo(ANTRA(), [(a[0], max(.002, a[1])), b, (b[0] + .012, b[1]), (b[0] + .045, .002), (a[0], .002)], largo * .5, r=.004); accessorio(acc, largo / 2 + .055, y + .02)

def carrello():
    """carrello da studio: colonna con due cassetti, ripiano con il bordo, ruote con il freno"""
    l = p = .5; g = BIANCO()
    for x in (-1, 1):
        for y in (-1, 1): ruota(x * .205, y * .205); cilindro(CROMO(), .012, .78, x * .222, y * .222, .1)
    scatola(CHIARO(), l, p, .03, z=.085, r=.012); scatola(g, l, p, .022, z=.873, r=.01)
    for y in (-1, 1): scatola(CROMO(), l - .04, .008, .008, 0, y * .235, .915, r=.003)
    for x in (-1, 1): scatola(CROMO(), .008, l - .04, .008, x * .235, 0, .915, r=.003); [cilindro(CROMO(), .004, .024, x * .235, y * .235, .893, lati=10) for y in (-1, 1)]
    scatola(g, .4, .42, .3, z=.565, r=.01); scatola(CHIARO(), l - .03, p - .03, .016, z=.36, r=.006)
    for z in (.575, .72): scatola(g, .38, .014, .135, 0, -.212, z, r=.004); scatola(CROMO(), .16, .014, .012, 0, -.236, z + .09, r=.004); [scatola(CROMO(), .01, .022, .01, x * .07, -.226, z + .091, r=.002) for x in (-1, 1)]

P = dict(alto=.22, spesso=.045); M = dict(alto=.16, spesso=.035)
CATALOGO = {
    'carrello': carrello,
    **{i: (lambda i=i, a=a: frontale(i, acc=a, **P)) for i, a in {'diacare-5000': 'tecar', 'genesy-3000': 'elettrodi', 'magnum-3000-pro': 'magneti', 'magnum-3500-pro': 'magneti', 'medisound-3000': 'ultrasuoni', 'physiolaser-12-0-pro': 'laser', 'physiolaser-6-0-pro': 'laser', 'podcare-12-0-pro': 'laser', 'podcare-6-0-pro': 'laser'}.items()},
    **{i: (lambda i=i, a=a: frontale(i, acc=a, **M)) for i, a in {'genesy-1500': 'elettrodi', 'genesy-300-pro': 'elettrodi', 'genesy-600': 'elettrodi', 'magnum-2500': 'magneti', 'magnum-xl-pro': 'magneti', 'physiolaser-1000': 'laser', 'physiolaser-500': 'laser', 'physiolaser-12-0': 'laser', 'physiolaser-2-0': 'laser', 'physiolaser-6-0': 'laser', 'podcare-6-0': 'laser'}.items()},
    'genesy-s2': lambda: frontale('genesy-s2', .13, .025, 'elettrodi'),
    # nelle loro foto si legge la stessa mascherina dei modelli 6.0 e 12.0 Pro
    'podcare-2-0': lambda: frontale('podcare-2-0', acc='emergenza', da='podcare-6-0', **M), 'podcare-2-0-pro': lambda: frontale('podcare-2-0-pro', acc='emergenza', da='podcare-12-0-pro', **P),
    'presscare-g300m': lambda: frontale('presscare-g300m', .185, .2, inclina=80, supporto=False), 'wireless-pro-4-ch-full': lambda: frontale('wireless-pro-4-ch-full', .3, .07, inclina=50),
    'duo-tens': lambda: senza_foto(.13, .08, .025, '#3f6f9a', 'elettrodi'), 'magnetocemp-elite': lambda: senza_foto(.16, .1, .035, '#2f7a5c', 'magneti'),
    'magnetomed-7200': lambda: console(), 'ultrasonic-1300': lambda: console((-1,)), 'ultrasonic-1500': lambda: console((-1, 1)), 'lasermed-2200': lambda: console((-1,)), 'vikare-8-w': lambda: console((), True, 0, True),
    'combimed-2200': lambda: console((-1,), tamponi=4), 'therapic-9200': lambda: console(tamponi=4), 'therapic-9400': lambda: console(tamponi=8), 'combimed-4000': combimed4000,
    'medi-et2': lambda: medi('elettrodi'), 'medi-et4': lambda: medi('elettrodi'), 'medi-laser-lllt': lambda: medi('laser', 'medi-laser-lllt'), 'med-us': lambda: medi('ultrasuoni'), 'medi-mag-2': lambda: medi('magneti'), 'medi-combi': lambda: medi('ultrasuoni', l=.3, p=.37, h=.23),
    'bipower-lux': lambda: notte('bipower-lux', [(43, 2.5), (81, 11.5), (53.5, 46), (9, 33)], 'laser'), 'crystal-yag': lambda: notte('crystal-yag', [(43, 2.5), (81, 11.5), (53.5, 46), (9, 33)], 'laser'),
    'hr-tek': lambda: notte('hr-tek', [(40.5, 2.5), (79, 8.5), (49.5, 40.5), (4, 32)], 'tecar'), 'shock-med': lambda: notte('shock-med', [(53.5, 2), (81, 14), (30.5, 48), (5, 27.5)], 'urto'),
    **{i: (lambda i=i, a=a: physioled(i, a)) for i, a in {'electra': 'elettrodi', 'lambda': 'laser', 'lambda-yag': 'laser', 'pressa': None, 'sonora': 'ultrasuoni', 'tesla': 'magneti', 'tesla-pulse': 'magneti', 'therma': 'tecar'}.items()},
    'magnetomed-8400': carrello_eme, 'pressomed-2900': carrello_eme, 'pr999-4-w': pr999, 'pr999-8-w': pr999, 'radarmed-2500-cp': radarmed,
    'back-3-tx': lambda: winback(False), 'back-4-tx': lambda: winback(True), 'magrex': magrex,
    'lilycare': lambda: medispec('lilycare', [(28.5, 7.5), (95.5, 7.5), (83.5, 58), (1, 50)], '#b8327f'), 'omnispec-orthospec': lambda: medispec('omnispec-orthospec', [(26.5, 10.5), (91.5, 10.5), (98.5, 58.5), (25.5, 59)], '#2a2fa8'),
    'radialspec-neo': radialspec, 'diacare-7000': diacare7000, 'shockwave-2000-med-line': shockwave, 'vacuumed': vacuumed,
}

def fai(i):
    bpy.ops.wm.read_factory_settings(use_empty=True); MATI.clear(); VOLTO.clear(); CATALOGO[i]()
    o = [x for x in bpy.data.objects if x.type == 'MESH']; bpy.ops.object.select_all(action='DESELECT')
    for x in o: x.select_set(True); bpy.context.view_layer.objects.active = x
    bpy.ops.object.convert(target='MESH')
    for x in o:
        uv = x.data.uv_layers
        if x.data.materials and any(m.node_tree.nodes.get('Image Texture') for m in x.data.materials): continue
        while uv: uv.remove(uv[0])
        uv.new(name='UVMap')
    bpy.ops.object.join(); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); me = bpy.context.object.data
    bpy.context.object.name = i; me.uv_layers['UVMap'].active = True; me.uv_layers['UVMap'].active_render = True
    bpy.ops.export_scene.gltf(filepath=f'{FUORI}/{i}.glb', export_format='GLB', export_image_format='WEBP', export_image_quality=86, export_yup=True, export_apply=True, export_animations=False)
    v = [bpy.context.object.matrix_world @ Vector(c) for c in bpy.context.object.bound_box]; d = [max(q[k] for q in v) - min(q[k] for q in v) for k in range(3)]
    print('OK', i, 'l %.2f p %.2f h %.2f' % tuple(d), 'min z %.3f' % min(q.z for q in v), len(bpy.context.object.data.polygons), 'facce', os.path.getsize(f'{FUORI}/{i}.glb') // 1024, 'KB')

if __name__ == '__main__':
    for i in sys.argv[1:] or CATALOGO: fai(i)
