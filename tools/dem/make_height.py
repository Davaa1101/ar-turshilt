# Ширээн газрын зургийн уул, өндөрлөгийн товгор: бодит газрын өндрийг (AWS Open Data «Terrain Tiles», terrarium,
# zoom 5) сурах бичгийн газрын зурагт (media/<нэр>/map.jpg) тааруулж, саарал өндрийн зураг (media/<нэр>/height.png) гаргана.
#   1. Татах (нэг удаа, ~4.4 MB, 54 хавтан):  .cache/dem/z5/{x}_{y}.png  (x 20..28, y 10..15)
#        https://s3.amazonaws.com/elevation-tiles-prod/terrarium/5/{x}/{y}.png
#   2. python tools/dem/make_height.py   (PIL, numpy, scipy хэрэгтэй — ж: ComfyUI-ийн python_embeded)
# Сурах бичгийн зураг гараар зурсан (проекц нь тодорхойгүй, гажуудалтай) тул хот, нуур, хойг зэрэг тулгуур цэгүүдээр
# зургийн пикселээс (уртраг, өргөрөг) руу thin-plate spline хувиргалт тааруулна. Далай: Сүн улсын зурагт өнгөөр нь
# (ногоовтор цэнхэр), Тан улсын зурагт (усан будаг) бодит өндрийн далайн түвшнээр.
# Өндрийг 0..6500 м -> 0..1 (0.7 зэрэгт: нам дор газар ч бага зэрэг товойно), 8 битийн саарал PNG.
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.interpolate import RBFInterpolator

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
Z, X0, X1, Y0, Y1 = 5, 20, 28, 10, 15
TILE = 256
DEBUG = os.path.join(ROOT, ".cache", "dem", "debug"); os.makedirs(DEBUG, exist_ok=True)

# (зургийн px x, y) -> (өргөрөг, уртраг)
CONTROL = {
    "song": {
        "kaifeng": (535, 395, 34.80, 114.31), "hangzhou": (723, 526, 30.27, 120.15), "fuzhou": (713, 658, 26.07, 119.30),
        "guangzhou": (537, 791, 23.13, 113.26), "taiwanN": (803, 692, 25.28, 121.55), "taiwanS": (795, 800, 21.93, 120.85),
        "hainan": (420, 935, 19.20, 109.70), "leizhou": (432, 893, 20.30, 110.15), "qinghai": (122, 325, 36.90, 100.20),
        "shandong": (752, 290, 37.40, 122.60), "poyang": (612, 580, 29.10, 116.30), "dongting": (493, 590, 29.30, 112.90),
        "taihu": (725, 488, 31.20, 120.20), "hongze": (672, 430, 33.30, 118.70),
    },
    "tang": {
        "balkhashW": (300, 150, 46.10, 74.00), "balkhashE": (418, 110, 46.80, 78.90), "sogd": (90, 360, 39.70, 67.00),
        "dunhuang": (884, 130, 40.14, 94.66), "changan": (1176, 387, 34.27, 108.94), "luoyang": (1273, 347, 34.62, 112.45),
        "taiyuan": (1241, 267, 37.87, 112.55), "yunzhou": (1213, 199, 40.09, 113.30), "yangtze": (1540, 392, 31.40, 121.80),
        "guangzhou": (1411, 703, 23.13, 113.26), "hainan": (1333, 835, 19.20, 109.70), "bengal": (775, 860, 22.00, 90.00),
        "himalaya": (505, 790, 28.50, 84.00), "shandong": (1556, 330, 37.00, 122.40),
    },
}
SMOOTH = {"song": 0.3, "tang": 2.0}
WHITE_BOX = {"tang"}   # цагаан тайлбарын хайрцагтай зураг (Сүн улсынх газар нь цагаан тул хамаарахгүй)
# Нэрс ширээн дээр агаарт хөвдөг болсон (make_names.py) тул доорх газрыг тэгшлэх шаардлагагүй — товгор байгалийн хэвээр
FLATTEN_NAMES = False
# Автоматаар олдоогүй (налуу, бүдэг) нэрсийн хүрээ, газрын зургийн бүтэн нягтын px: (x0, y0, x1, y1)
EXTRA_FLAT = {"tang": [(345, 900, 485, 950), (430, 745, 585, 825), (1048, 392, 1168, 448), (1300, 335, 1380, 368), (1255, 250, 1380, 280)]}


def load_dem():
    E = np.zeros(((Y1 - Y0 + 1) * TILE, (X1 - X0 + 1) * TILE), np.float32)
    for x in range(X0, X1 + 1):
        for y in range(Y0, Y1 + 1):
            a = np.asarray(Image.open(os.path.join(ROOT, ".cache", "dem", "z5", f"{x}_{y}.png")).convert("RGB")).astype(np.float32)
            E[(y - Y0) * TILE:(y - Y0 + 1) * TILE, (x - X0) * TILE:(x - X0 + 1) * TILE] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    return E


def dem_px(lon, lat):
    n = TILE * 2 ** Z
    x = (lon + 180) / 360 * n - X0 * TILE
    lr = np.radians(np.clip(lat, -85, 85))
    y = (1 - np.log(np.tan(lr) + 1 / np.cos(lr)) / math.pi) / 2 * n - Y0 * TILE
    return x, y


def main(names):
    E = load_dem()
    for name in names:
        img = Image.open(os.path.join(ROOT, "media", name, "map.jpg")).convert("RGB")
        W, H = img.size
        s = 0.5                                                   # өндрийн зураг = газрын зургийн хагас нягт
        w, h = round(W * s), round(H * s)
        cp = np.array(list(CONTROL[name].values()), float)
        f = RBFInterpolator(cp[:, :2], cp[:, [3, 2]], kernel="thin_plate_spline", smoothing=SMOOTH[name])
        res = np.abs(f(cp[:, :2]) - cp[:, [3, 2]]).max(1)
        print(name, "control residual (deg):", dict(zip(CONTROL[name], np.round(res, 2))))
        yy, xx = np.mgrid[0:h, 0:w]
        P = np.stack([(xx.ravel() + 0.5) / s, (yy.ravel() + 0.5) / s], 1)
        ll = f(P)
        dx, dy = dem_px(ll[:, 0], ll[:, 1])
        elev = ndimage.map_coordinates(E, [dy, dx], order=1, mode="nearest").reshape(h, w)
        a = np.asarray(img.resize((w, h), Image.BILINEAR)).astype(int)
        R, G, B = a[..., 0], a[..., 1], a[..., 2]
        if name == "song":
            sea = (G > R + 22) & (B > R + 12)                          # ногоовтор цэнхэр далай, нуур, гол
            sea = ndimage.binary_opening(sea, iterations=3)            # нарийн гол мөрнийг хасна
            land = ~sea
        else:
            land = elev > 0
            blue = (B > R - 8) & ~((G > R + 10)) & (R < 215)            # тод цэнхэр будсан далайн хэсэг
            land &= ~ndimage.binary_opening(blue, iterations=2)
            terr = (G > R + 10) & (G > B + 60) | ((R > G + 40) & (B > G))   # улсын нутаг (ногоон, хүрэн ягаан) — далайд унахгүй
            land |= ndimage.binary_opening(terr, iterations=2)
        hn = (np.clip(elev, 0, 6500) / 6500) ** 0.7
        hn = np.where(land, np.maximum(hn, 0.04), 0.0)                 # хуурай газар далайгаас бага зэрэг дээш
        hn = ndimage.gaussian_filter(hn, 1.0)
        # Нэрс (зурагт хэвлэсэн бичиг) уулын товгор дээр долгионтохгүйн тулд бичгийн доорх хэсгийг тэгшилнэ: бараан,
        # өнгөгүй пикселийг үгээр нийлүүлж (хэвтээ closing), үгийн хэмжээтэй бүлгийн хүрээг тухайн хүрээний дундаж өндрөөр
        # тэгшлээд ирмэгийг зөөлрүүлнэ. Урт шугам (хил, гол) үгийн хэмжээнээс том тул хөндөгдөхгүй.
        lum = a.mean(2); sat = a.max(2) - a.min(2)
        dark = (lum < 100) & (sat < 70)
        words = ndimage.binary_closing(dark, structure=np.ones((3, 9)))
        lab, nl = ndimage.label(words)
        flat_m = np.zeros_like(hn); flat_v = np.zeros_like(hn); boxes = []
        for i, sl in enumerate(ndimage.find_objects(lab)):
            hh, ww = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
            dens = dark[sl].sum() / max(1, hh * ww)
            if not (5 <= hh <= 44 and 6 <= ww <= 240 and dens > 0.1): continue   # 44: налуу бичиг (Гималай)
            y0, y1 = max(0, sl[0].start - 4), min(h, sl[0].stop + 4); x0, x1 = max(0, sl[1].start - 5), min(w, sl[1].stop + 5)
            flat_m[y0:y1, x0:x1] = 1; flat_v[y0:y1, x0:x1] = hn[y0:y1, x0:x1].mean(); boxes.append((x0, y0, x1, y1))
        for (x0, y0, x1, y1) in EXTRA_FLAT.get(name, []):
            sl = (slice(int(y0 * s), int(y1 * s)), slice(int(x0 * s), int(x1 * s)))
            flat_m[sl] = 1; flat_v[sl] = hn[sl].mean(); boxes.append((sl[1].start, sl[0].start, sl[1].stop, sl[0].stop))
        if name in WHITE_BOX:   # тайлбарын цагаан хайрцаг (Тан улсын зургийн зүүн доод буланд)
            wb = ndimage.binary_opening((lum > 232) & (sat < 30), iterations=3)
            lab2, _ = ndimage.label(wb)
            for sl in ndimage.find_objects(lab2):
                if (sl[0].stop - sl[0].start) * (sl[1].stop - sl[1].start) > 4000:
                    flat_m[sl] = 1; flat_v[sl] = hn[sl].mean(); boxes.append((sl[1].start, sl[0].start, sl[1].stop, sl[0].stop))
        wgt = np.clip(ndimage.gaussian_filter(flat_m, 1.5) * 1.6, 0, 1)
        lvl = ndimage.gaussian_filter(flat_v * flat_m, 1.5) / np.maximum(ndimage.gaussian_filter(flat_m, 1.5), 1e-4)
        if FLATTEN_NAMES: hn = hn * (1 - wgt) + lvl * wgt
        print(name, f"{len(boxes)} name boxes" + (" flattened" if FLATTEN_NAMES else " (not flattened: names float, make_names.py)"))
        out = os.path.join(ROOT, "media", name, "height.png")
        Image.fromarray(np.clip(hn * 255 + 0.5, 0, 255).astype(np.uint8)).save(out, optimize=True)
        print(name, "->", out, f"{w}x{h}", f"{os.path.getsize(out) // 1024} KB")
        # шалгах зураг: сүүдэрлэлт + тулгуур цэгүүд газрын зураг дээр
        gy, gx = np.gradient(hn * 60)
        shade = np.clip(0.75 + (-gx * 0.7 - gy * 0.7) * 0.5, 0.35, 1.3)
        dbg = Image.fromarray(np.clip(a * shade[..., None], 0, 255).astype(np.uint8))
        d = ImageDraw.Draw(dbg)
        coast = land ^ ndimage.binary_erosion(land, iterations=1)
        dbg_a = np.asarray(dbg).copy(); dbg_a[coast] = (0, 90, 255); dbg = Image.fromarray(dbg_a); d = ImageDraw.Draw(dbg)
        for bx in boxes: d.rectangle(bx, outline=(255, 0, 255))
        for k, (px, py, la, lo) in CONTROL[name].items():
            d.ellipse([px * s - 4, py * s - 4, px * s + 4, py * s + 4], outline=(255, 0, 0), width=2); d.text((px * s + 5, py * s - 6), k, fill=(255, 0, 0))
        dbg.save(os.path.join(DEBUG, f"{name}_shade.png"))


if __name__ == "__main__":   # make_floor_map.py эндээс CONTROL, load_dem-ийг импортлоно
    main(sys.argv[1:] or ["song", "tang"])
