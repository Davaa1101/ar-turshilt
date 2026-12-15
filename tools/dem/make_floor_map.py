# Шалан дээрх газрын зургийн дэвсгэр (js/mapboard.js-ийн tableImage): сурах бичгийн бүдэг, бага нягтралтай зургийн оронд
# бодит газарзүйн өгөгдлөөс өндөр нягтралтай, тод өнгөтэй зургийг шинээр зурна. Багшийн хүсэлтээр (2026-12-15): «газрын
# зургийн нягтаршил, өнгөний ялгарал маш муу» — шалан дээр 4–5 м болж томроход сурах бичгийн зураг бүдгэрч байв.
#   python tools/dem/make_floor_map.py [tang|song]      (PIL, numpy, scipy — ж: ComfyUI-ийн python_embeded)
#     -> media/<нэр>/map_floor.webp        дэвсгэр зураг (Тан 4096 px, Сүн 2862 px өргөн)
#        media/<нэр>/region_<бүс>.png      улс бүрийн маск (сурах бичгийн зургийн нягтаар) — гэрэлтүүлэх, бүдгэрүүлэх, товойлгоход
#        .cache/dem/debug/<нэр>_floor.jpg  шалгах жижиг хувилбар
# Эх өгөгдөл:
#   - газрын өндөр, далайн гүн: .cache/dem/z5 (AWS Terrain Tiles; make_height.py-ийн тайлбарыг үз) — эрэг, уул, далайн өнгө;
#   - гол мөрөн, нуур: .cache/ne/ne_10m_rivers_lake_centerlines.geojson, ne_10m_lakes.geojson (Natural Earth, нийтийн өмч;
#     https://github.com/nvkelso/natural-earth-vector/tree/master/geojson -оос татна);
#   - улсын нутаг: сурах бичгийн зургийн (media/<нэр>/map.jpg) өнгөөр (js/mapboard.js-ийн RULES-тэй ижил дүрэм).
# Зураг сурах бичгийн зургийн пикселийн орон зайд хэвээр (make_height.py-ийн thin-plate spline: px -> уртраг, өргөрөг) —
# хичээлийн бүх координат (хот, сум, зам, нэрс) хүчинтэй. Сурах бичгийн эрэг, бодит эрэг хоёр хэдэн px зөрдөг тул
# сурах бичигт далай гэж будсан боловч бодит хуурай газар болох хэсэгт хамгийн ойрын улсын өнгийг өгнө (эрэг дагуу завсаргүй).
# Тайлбарын хайрцаг, нэрсийг зурахгүй — хөтөч тэдгээрийг тод фонтоор хөвүүлдэг (make_names.py); хайрцаг давхар гарч байв.
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.interpolate import RBFInterpolator
from scipy.spatial import cKDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from make_height import CONTROL, SMOOTH, ROOT, load_dem, dem_px

OUT_W = {"tang": 4096, "song": 2862}
NE = os.path.join(ROOT, ".cache", "ne")
DEBUG = os.path.join(ROOT, ".cache", "dem", "debug"); os.makedirs(DEBUG, exist_ok=True)
# улсын нутаг: (түлхүүр, дүрэм, дүүргэх өнгө, нүх битүүлэх радиус px, хамгийн бага талбай px) — өнгө хоорондоо ба хөрш
# газраас (цайвар элсэн өнгө) тод ялгарна. Радиус: сурах бичгийн зурагт улсын нутгийг хэрчсэн гол, хэрмийн зурвасыг нөхнө.
REGIONS = {
    "tang": [("green", lambda r, g, b: (g > r + 6) & (g > b + 45) & (g > 100), (0.36, 0.66, 0.24), 8, 1500),
             ("purple", lambda r, g, b: (r > g + 22) & (b > g - 30) & (r > 70) & (r < 222) & (g < 150) & ~((r > 195) & (g < 90) & (b < 90)),
              (0.66, 0.34, 0.62), 16, 20000)],   # улаан хүрэн сүүдэртэй хэсгийг ч (хотын улаан цэг биш)
    "song": [("song", lambda r, g, b: (r > 200) & (r - g > 15) & (b > g + 1), (0.90, 0.42, 0.50), 10, 1500),
             ("tangut", lambda r, g, b: (r - b > 40) & (g - b > 30) & (r - g < 25), (0.95, 0.80, 0.22), 10, 3000),
             ("khitan", lambda r, g, b: (r - g > 20) & (g > b + 10) & (r - b > 40), (0.93, 0.55, 0.20), 10, 3000)],
}
# хотын улаан цэг: хичээлийн points-ийн түлхүүрүүд (lessons/tangsong.json)
CITIES = {"tang": ["changan", "luoyang", "yunan", "taiyuan", "longmen", "hangzhou", "guangzhou", "dunhuang"],
          "song": ["kaifeng", "hangzhou", "fuzhou", "guangzhou"]}
# Тан улсын зурагт далай шаргал (газартай ижил өнгө) тул бодит эргээс COAST_STRIP px дотор, улсын нутгаас NEAR_REGION px
# дотор байгаа будаагүй газрыг өнгөөр нь ялгахгүй (тодорхойгүй гэж үзээд ойрын улсаар дүүргэнэ)
COAST_STRIP = {"tang": 70, "song": 0}; NEAR_REGION = 80
RIVER_RANK = {"tang": 6, "song": 8}     # Natural Earth scalerank: бага = том гол
LAKE_RANK = {"tang": 6, "song": 8}
# өндрийн өнгө (м -> RGB): улсын нутгаас бусад газар — цайвар, саармаг (улсын өнгө тодорно)
HYPS = [(0, (0.93, 0.91, 0.80)), (400, (0.92, 0.88, 0.74)), (1500, (0.87, 0.80, 0.63)), (3000, (0.80, 0.70, 0.54)),
        (4600, (0.75, 0.66, 0.54)), (5500, (0.82, 0.78, 0.73)), (6300, (0.96, 0.96, 0.97))]
FILL = {"tang": 90, "song": 40}        # тодорхойгүй хэсгийг хуурай газраар дамжин ойрын улсаар дүүргэх зай (эх зургийн px)
SEA_SHALLOW, SEA_DEEP, SEA_COAST = np.array((0.56, 0.80, 0.90)), np.array((0.16, 0.42, 0.68)), np.array((0.80, 0.93, 0.96))
RIVER, LAKE, COAST = np.array((0.16, 0.44, 0.80)), np.array((0.30, 0.62, 0.88)), np.array((0.10, 0.27, 0.42))
sst = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))


def resize(a, size, mode=Image.BICUBIC):
    """float32 [0..1] массивыг (W, H) хэмжээтэй болгоно."""
    return np.asarray(Image.fromarray(np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8)).resize(size, mode)).astype(np.float32) / 255


def render(name):
    src = np.asarray(Image.open(os.path.join(ROOT, "media", name, "map.jpg")).convert("RGB")).astype(np.int32)
    H, W = src.shape[:2]; OW = OUT_W[name]; S = OW / W; OH = round(H * S)
    print(f"[{name}] {W}x{H} -> {OW}x{OH} (x{S:.2f})")
    # ---------- 1. px -> (уртраг, өргөрөг) -> газрын өндөр ----------
    cp = np.array(list(CONTROL[name].values()), float)
    tps = RBFInterpolator(cp[:, :2], cp[:, [3, 2]], kernel="thin_plate_spline", smoothing=SMOOTH[name])
    G = 8; gw, gh = OW // G + 2, OH // G + 2
    gy, gx = np.mgrid[0:gh, 0:gw]
    ll = tps(np.stack([(gx.ravel() * G + 0.5) / S, (gy.ravel() * G + 0.5) / S], 1))        # зангилаа бүрийн (lon, lat)
    LON, LAT = ll[:, 0].reshape(gh, gw), ll[:, 1].reshape(gh, gw)
    dx, dy = dem_px(LON, LAT)
    yy, xx = np.mgrid[0:OH, 0:OW].astype(np.float32)
    fdx = ndimage.map_coordinates(dx, [yy / G, xx / G], order=1); fdy = ndimage.map_coordinates(dy, [yy / G, xx / G], order=1)
    E = load_dem()
    elev = ndimage.map_coordinates(E, [fdy, fdx], order=3, mode="nearest").astype(np.float32)
    del fdx, fdy, yy, xx
    elev = ndimage.gaussian_filter(elev, 1.0)
    px_m = float(np.median(np.hypot(np.diff(LON, axis=1) * np.cos(np.radians(LAT[:, 1:])), np.diff(LAT, axis=1))) * 111000 / G)
    print(f"[{name}] elevation {elev.min():.0f}..{elev.max():.0f} m, {px_m:.0f} m/px")
    # ---------- 2. хуурай газар / далай ----------
    wet = elev <= 0
    lab, n = ndimage.label(wet)
    if n:
        area = ndimage.sum(wet, lab, np.arange(1, n + 1)); edge = np.zeros(n + 1, bool)
        for sl in (lab[0], lab[-1], lab[:, 0], lab[:, -1]): edge[np.unique(sl)] = True
        keep = np.zeros(n + 1, bool); keep[1:] = (area > 0.0006 * OW * OH) | edge[1:]; keep[0] = False
        sea = keep[lab]                                                                    # далайн түвшнээс доорх эх газрын хотгорыг далай гэхгүй
    else: sea = wet
    del lab
    land_a = ndimage.gaussian_filter((~sea).astype(np.float32), 0.8)
    land_a = np.clip((land_a - 0.5) * 2.2 + 0.5, 0, 1)                                       # ирмэг нь ~1.5 px зөөлөн
    d_sea = ndimage.distance_transform_edt(sea).astype(np.float32)                         # эргээс далай руу (px)
    # ---------- 3. улсын нутаг (сурах бичгийн өнгөөр) ----------
    r, g, b = src[..., 0], src[..., 1], src[..., 2]
    if name == "song": tsea = ndimage.binary_opening((g > r + 22) & (b > r + 12), iterations=3)
    else: tsea = ndimage.binary_opening((b > r - 8) & ~(g > r + 10) & (r < 215), iterations=2)
    # Тодорхойгүй пиксел (бараан шугам — гол, хэрэм, хил; бичиг; хотын улаан цэг; далай, нуур, гол; Тан улсын зурагт эргийн
    # зурвас) → хуурай газраар дамжин (далай гатлахгүй: арал эх газрын өнгийг авахгүй) хамгийн ойрын тодорхой пикселийн
    # ангиллыг (аль нэг улс эсвэл бусад газар) авна: улсын нутаг шугам, бичгээр хэрчигдэхгүй, бодит эрэгт тулна.
    lum = 0.3 * r + 0.59 * g + 0.11 * b
    land_s = np.asarray(Image.fromarray((~sea).astype(np.uint8) * 255).resize((W, H), Image.BILINEAR)) > 127   # бодит хуурай газар, эх зургийн нягтаар
    inner = np.zeros((H, W), bool); inner[12:-12, 12:-12] = True                             # зургийн хүрээ (бор зураас) улс биш
    rules = [ndimage.binary_opening(rule(r, g, b) & inner, iterations=1) for key, rule, col, cr, amin in REGIONS[name]]
    anyr = np.any(rules, 0)
    unknown = ((lum < 118) | ((r > 190) & (g < 110) & (b < 110)) | tsea | ((g > r + 22) & (b > r + 12))) & ~anyr
    if COAST_STRIP[name]:
        unknown |= (ndimage.distance_transform_edt(land_s) < COAST_STRIP[name]) & (ndimage.distance_transform_edt(~anyr) < NEAR_REGION) & ~anyr
    OTHER = len(rules) + 1
    lab_s = np.where(unknown | ~land_s, 0, OTHER).astype(np.uint8)
    for i, m in enumerate(rules): lab_s[m & land_s] = i + 1
    todo = (lab_s == 0) & ndimage.binary_dilation(land_s, iterations=3)                    # нарийн хоолой, голын амыг (≤ 6 px) гатална — эргийн арал, бэлчир эх газрынхаа өнгөөр
    for it in range(FILL[name]):   # геодези тэлэлт: алхам бүрт ангилал бүр 1 px (ээлжлэн 4 ба 8 хөрш — дугуй хэлбэртэй)
        if not todo.any(): break
        st_ = ndimage.generate_binary_structure(2, 1 if it % 2 else 2); new = np.zeros_like(lab_s)
        for k in range(1, OTHER + 1):
            gk = ndimage.binary_dilation(lab_s == k, structure=st_) & todo & (new == 0); new[gk] = k
        lab_s[new > 0] = new[new > 0]; todo &= new == 0
    lab_s[lab_s == OTHER] = 0
    for i, (key, rule, col, cr, amin) in enumerate(REGIONS[name]):   # гол, хэрмийн зурвас, жижиг нүхийг битүүлж, хэлтэрхийг хаяна
        m0 = lab_s == i + 1; pad = cr + 2
        m = np.pad(m0, pad); m = ndimage.binary_closing(m, structure=ndimage.generate_binary_structure(2, 1), iterations=cr)[pad:-pad, pad:-pad]
        m = ndimage.binary_fill_holes(m) & land_s
        cl, cn = ndimage.label(m)
        if cn: m = np.isin(cl, 1 + np.nonzero(ndimage.sum(m, cl, np.arange(1, cn + 1)) > amin)[0])
        lab_s[m0] = 0; lab_s[m & (lab_s == 0)] = i + 1
    Image.fromarray((lab_s * (255 // max(1, len(rules)))).astype(np.uint8)).save(os.path.join(DEBUG, f"{name}_regions.png"))
    reg_a = {}
    for i, (key, rule, col, cr, amin) in enumerate(REGIONS[name]):
        f = ndimage.gaussian_filter((lab_s == i + 1).astype(np.float32), 1.5)
        a = np.clip((resize(f, (OW, OH)) - 0.5) * (4.2 * S / 2.4) + 0.5, 0, 1) * land_a
        reg_a[key] = a
        print(f"[{name}] region {key}: {100 * a.mean():.1f}% of the map")
    # ---------- 4. газрын гадарга: өндрийн өнгө + сүүдэрлэлт ----------
    hs = np.array([h for h, c in HYPS], np.float32); land = np.zeros((OH, OW, 3), np.float32)
    ec = np.clip(elev, 0, 6500)
    for k in range(3): land[..., k] = np.interp(ec, hs, [c[k] for h, c in HYPS])
    lum0 = land @ np.array([0.3, 0.59, 0.11], np.float32)
    for i, (key, rule, col, cr, amin) in enumerate(REGIONS[name]):
        a = reg_a[key][..., None]
        d_in = ndimage.distance_transform_edt(reg_a[key] > 0.5).astype(np.float32)          # хилээс дотогш: ирмэг дагуу бараан, ханасан зурвас
        band = np.exp(-d_in / (16 * S / 2.4))[..., None]
        base = np.array(col, np.float32)[None, None, :] * (0.80 + 0.26 * lum0[..., None])    # өндөр газар бага зэрэг бараан
        base = base * (1 - 0.30 * band)
        land = land * (1 - a) + base * a
    gy_, gx_ = np.gradient(elev); slope = np.hypot(gx_, gy_) / px_m
    st = np.arctan(9.0 * slope) / (math.pi / 2)                                             # эгц газар бараан (чиглэлгүй)
    dirn = np.clip((-gx_ - gy_) / px_m * 9.0, -1.2, 1.2) * 0.5                               # баруун хойноос тусах зөөлөн гэрэл
    tpi = (elev - ndimage.gaussian_filter(elev, 6 * S / 2.4)) / 900.0                        # хяр цайвар, хөндий бараан
    shade = np.clip(1.03 - 0.62 * st + 0.16 * dirn / (1 + np.abs(dirn)) * 2 + 0.22 * np.tanh(tpi), 0.42, 1.18)
    land *= shade[..., None]
    del gy_, gx_, slope, st, dirn, tpi
    # ---------- 5. хилийн шугам ----------
    for i, (key, rule, col, cr, amin) in enumerate(REGIONS[name]):
        inside = reg_a[key] > 0.5
        d = np.where(inside, ndimage.distance_transform_edt(inside), ndimage.distance_transform_edt(~inside)).astype(np.float32)
        line = np.clip(1.6 * S / 2.4 + 0.5 - d, 0, 1) * land_a * (d_sea < 0.5)                # эрэг дагуу биш (тэнд эргийн шугам)
        coastal = ndimage.maximum_filter(sea, size=int(7 * S / 2.4) | 1)
        line = line * ~coastal
        land = land * (1 - 0.85 * line[..., None]) + (np.array(col, np.float32) * 0.32)[None, None, :] * 0.85 * line[..., None]
    # ---------- 6. гол мөрөн, нуур (Natural Earth) ----------
    node = np.stack([LON.ravel() * math.cos(math.radians(float(LAT.mean()))), LAT.ravel()], 1); tree = cKDTree(node)
    kx = math.cos(math.radians(float(LAT.mean())))
    def to_px(lonlat):   # (lon, lat) -> гаралтын px: ойрын зангилаа + локал шугаман засвар
        ll_ = np.asarray(lonlat, float)[:, :2]; q = np.stack([ll_[:, 0] * kx, ll_[:, 1]], 1)
        dd, ii = tree.query(q); iy, ix = np.divmod(ii, gw)
        ixc, iyc = np.clip(ix, 1, gw - 2), np.clip(iy, 1, gh - 2)
        a11 = (LON[iyc, ixc + 1] - LON[iyc, ixc - 1]) / 2 * kx; a12 = (LON[iyc + 1, ixc] - LON[iyc - 1, ixc]) / 2 * kx
        a21 = (LAT[iyc, ixc + 1] - LAT[iyc, ixc - 1]) / 2; a22 = (LAT[iyc + 1, ixc] - LAT[iyc - 1, ixc]) / 2
        det = a11 * a22 - a12 * a21; ex = q[:, 0] - LON[iy, ix] * kx; ey = q[:, 1] - LAT[iy, ix]
        du = (a22 * ex - a12 * ey) / det; dv = (-a21 * ex + a11 * ey) / det
        ok = (np.abs(du) < 3) & (np.abs(dv) < 3)
        return (ix + du) * G + 0.5, (iy + dv) * G + 0.5, ok
    lo0, lo1, la0, la1 = LON.min() - 1, LON.max() + 1, LAT.min() - 1, LAT.max() + 1
    SS = 2; rmask = Image.new("L", (OW * SS, OH * SS), 0); rd = ImageDraw.Draw(rmask)
    rivers = json.load(open(os.path.join(NE, "ne_10m_rivers_lake_centerlines.geojson"), encoding="utf8"))["features"]; nr = 0
    for ft in rivers:
        p = ft["properties"]; rank = p.get("scalerank"); rank = 9 if rank is None else rank
        if rank > RIVER_RANK[name] or p.get("featurecla") not in ("River", "Lake Centerline") or not ft.get("geometry"): continue
        gm = ft["geometry"]; lines = gm["coordinates"] if gm["type"] == "MultiLineString" else [gm["coordinates"]]
        wd = (4.2 if rank <= 3 else 3.2 if rank <= 5 else 2.5 if rank == 6 else 2.0 if rank == 7 else 1.6) * S / 2.4
        for ln in lines:
            a = np.asarray(ln, float)
            if not len(a) or a[:, 0].max() < lo0 or a[:, 0].min() > lo1 or a[:, 1].max() < la0 or a[:, 1].min() > la1: continue
            x, y, ok = to_px(a); run = []
            for xi, yi, o in zip(x, y, ok):
                if o: run.append((xi * SS, yi * SS))
                else:
                    if len(run) > 1: rd.line(run, fill=255, width=max(1, round(wd * SS)), joint="curve"); nr += 1
                    run = []
            if len(run) > 1: rd.line(run, fill=255, width=max(1, round(wd * SS)), joint="curve"); nr += 1
    river_a = np.asarray(rmask.resize((OW, OH), Image.LANCZOS)).astype(np.float32) / 255
    lmask = Image.new("L", (OW * SS, OH * SS), 0); ld = ImageDraw.Draw(lmask); nlk = 0
    for ft in json.load(open(os.path.join(NE, "ne_10m_lakes.geojson"), encoding="utf8"))["features"]:
        p = ft["properties"]; nm = (p.get("name") or "") + " " + (p.get("name_alt") or "")
        if (9 if p.get("scalerank") is None else p["scalerank"]) > LAKE_RANK[name] or p.get("featurecla") not in ("Lake", "Alkaline Lake") or not ft.get("geometry"): continue
        if any(w in nm for w in ("Reservoir", "Shuiku", "Dam", "Sagar", "Bgeni", "Saktagychy", "Qayroqum")) or p.get("dam_name"): continue
        gm = ft["geometry"]; polys = gm["coordinates"] if gm["type"] == "MultiPolygon" else [gm["coordinates"]]
        for poly in polys:
            a = np.asarray(poly[0], float)
            if a[:, 0].max() < lo0 or a[:, 0].min() > lo1 or a[:, 1].max() < la0 or a[:, 1].min() > la1: continue
            x, y, ok = to_px(a)
            if ok.all(): ld.polygon([(xi * SS, yi * SS) for xi, yi in zip(x, y)], fill=255); nlk += 1
    lake_a = np.asarray(lmask.resize((OW, OH), Image.LANCZOS)).astype(np.float32) / 255
    print(f"[{name}] {nr} river segments, {nlk} lakes")
    river_a = np.maximum(river_a * (1 - lake_a), 0)
    halo = np.clip(ndimage.gaussian_filter(river_a, 1.6 * S / 2.4) * 2.2, 0, 1)[..., None] * 0.38   # цайвар хүрээ: ногоон, ягаан дээр ч тод
    land = land * (1 - halo) + np.array((0.90, 0.96, 1.0), np.float32)[None, None, :] * halo
    land = land * (1 - river_a[..., None]) + RIVER[None, None, :].astype(np.float32) * river_a[..., None]
    lake_edge = np.clip(ndimage.maximum_filter(lake_a, size=3) - ndimage.minimum_filter(lake_a, size=3), 0, 1) * 0.6
    land = land * (1 - lake_a[..., None]) + LAKE[None, None, :].astype(np.float32) * lake_a[..., None]
    land = land * (1 - lake_edge[..., None]) + COAST[None, None, :].astype(np.float32) * lake_edge[..., None]
    # ---------- 7. далай, эргийн шугам ----------
    depth = np.clip(-elev / 4200.0, 0, 1) ** 0.55
    seac = SEA_SHALLOW[None, None, :] * (1 - depth[..., None]) + SEA_DEEP[None, None, :] * depth[..., None]
    glow = np.exp(-d_sea / (22 * S / 2.4))[..., None] * 0.55
    seac = seac * (1 - glow) + SEA_COAST[None, None, :] * glow
    out = seac.astype(np.float32) * (1 - land_a[..., None]) + land * land_a[..., None]
    d_land = ndimage.distance_transform_edt(~sea).astype(np.float32)
    cl = np.clip(1.5 * S / 2.4 + 0.5 - np.minimum(np.where(sea, d_sea, 1e9), np.where(~sea, d_land, 1e9)), 0, 1) * 0.8
    out = out * (1 - cl[..., None]) + COAST[None, None, :].astype(np.float32) * cl[..., None]
    # ---------- 8. хотын улаан цэг (хичээлийн points-оос), хүрээ ----------
    lesson = json.load(open(os.path.join(ROOT, "lessons", "tangsong.json"), encoding="utf8"))
    pts = (lesson["map"] if name == "tang" else lesson["maps"][name]).get("points", {})
    dots = [tuple(pts[k]) for k in CITIES[name] if k in pts]
    img = Image.fromarray(np.clip(out * 255 + 0.5, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(img, "RGBA")
    rr = 9.5 * S / 2.4 * (1.0 if name == "tang" else 0.8)
    for cx, cy in dots:
        x, y = (cx + 0.5) * S, (cy + 0.5) * S
        d.ellipse([x - rr - 3, y - rr - 3, x + rr + 3, y + rr + 3], fill=(255, 255, 255, 235))
        d.ellipse([x - rr, y - rr, x + rr, y + rr], fill=(214, 34, 28, 255), outline=(120, 12, 10, 255), width=2)
    print(f"[{name}] city dots: {[(round(x), round(y)) for x, y in dots]}")
    fw = round(7 * S / 2.4)
    for k in range(fw): d.rectangle([k, k, OW - 1 - k, OH - 1 - k], outline=(70, 44, 22, 255))
    dst = os.path.join(ROOT, "media", name, "map_floor.webp"); img.save(dst, "WEBP", quality=88, method=6)
    img.resize((OW // 3, OH // 3), Image.LANCZOS).save(os.path.join(DEBUG, f"{name}_floor.jpg"), quality=90)
    print(f"[{name}] -> {dst} {os.path.getsize(dst) // 1024} KB")
    for key, a in reg_a.items():   # маск: сурах бичгийн зургийн нягтаар (js/mapboard.js: cfg.regions[*].mask)
        m = Image.fromarray(np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8)).resize((W, H), Image.LANCZOS)
        p = os.path.join(ROOT, "media", name, f"region_{key}.png"); m.save(p, optimize=True)
        print(f"[{name}] -> {p} {os.path.getsize(p) // 1024} KB")


if __name__ == "__main__":
    for nm in sys.argv[1:] or ["tang", "song"]: render(nm)
