# Ширээн газрын зургийн нэрс агаарт хөвөх (js/mapboard.js): сурах бичгийн зурагт хэвлэсэн нэрсийг (бараан бичиг) олж,
#   1. media/<нэр>/names.png + names.json — нэр бүрийн үсгийг (тунгалаг дэвсгэртэй, цагаан туяатай) нэг атлас зурагт;
#   2. media/<нэр>/map_table.jpg — бичгийг арилгасан (ойрын өнгөөр нөхсөн) газрын зураг, ширээн дээрх дэвсгэр.
# Ширээн дээр нэр бүр газрын товгороос 2 см дээр хавтгай хөвж, уулын товгорт гажихгүй. Босоо самбар эх зургаа хэвээр.
#   python tools/dem/make_names.py [song|tang]   (PIL, numpy, scipy) -> шалгах: .cache/dem/debug/<нэр>_names.png
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DEBUG = os.path.join(ROOT, ".cache", "dem", "debug"); os.makedirs(DEBUG, exist_ok=True)
# Нэрсийн хүрээ, бүтэн нягтын px (x0, y0, x1, y1). Тан улсын зураг (усан будаг, бичгийн өнгө янз бүр) — бүгдийг гараар;
# Сүн улсынх — автоматаар олоод дутууг EXTRA-д нэмнэ
MANUAL = {"tang": [
    (855, 40, 1285, 85),     # Зүүн Түрэгийн хаант улс
    (450, 70, 714, 106),     # ТУРКЕСТАН
    (742, 112, 872, 142),    # Дуньхуан
    (30, 343, 139, 380),     # СОГД
    (1228, 196, 1314, 228),  # Юнан
    (1255, 248, 1377, 278),  # Тайюань
    (1200, 290, 1337, 322),  # Лунмынь
    (1300, 336, 1377, 366),  # Лоян
    (1050, 392, 1168, 448),  # Чанань (Сиань)
    (1196, 424, 1312, 446),  # Хөх мөрөн
    (1396, 412, 1517, 442),  # Ханчжоу
    (1216, 478, 1397, 532),  # Тан улс
    (618, 576, 730, 610),    # Төвөд
    (1256, 681, 1387, 714),  # Гуанчжоу
    (430, 745, 585, 825),    # ГИМАЛАЙ (налуу)
    (350, 900, 488, 950),    # Энэтхэг (тайлбарын хайрцагтай давхцахгүй)
    (1140, 840, 1245, 985),  # АННАМ (босоо)
    (1528, 276, 1700, 310),  # Шар тэнгис
    (1583, 554, 1700, 622),  # Дорнод тэнгис
    (1460, 810, 1567, 882),  # Өмнөд тэнгис
]}
EXTRA = {"song": [(494, 755, 598, 784), (848, 183, 948, 272), (333, 193, 422, 224)]}   # Гуанжоу, Солонгос (налуу), Шар мөрөн
EXCLUDE = {"song": []}
LEGEND = {"tang": (0, 922, 348, 1064)}   # тайлбарын хайрцаг: бүхэлд нь тунгалаг биш хавтан болж хөвнө


def detect(a):
    lum = a.mean(2); sat = a.max(2) - a.min(2)
    dark = (lum < 95) & (sat < 60)
    words = ndimage.binary_closing(dark, structure=np.ones((5, 17)))
    lab, _ = ndimage.label(words)
    out = []
    for sl in ndimage.find_objects(lab):
        hh, ww = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
        dens = dark[sl].sum() / max(1, hh * ww)
        if 12 <= hh <= 80 and 14 <= ww <= 480 and dens > 0.12:
            out.append((sl[1].start - 4, sl[0].start - 4, sl[1].stop + 4, sl[0].stop + 4))
    return out, dark


def overlap(a, b):
    return not (a[2] <= b[0] or b[2] <= a[0] or a[3] <= b[1] or b[3] <= a[1])


def main(names):
    for name in names:
        img = Image.open(os.path.join(ROOT, "media", name, "map.jpg")).convert("RGB")
        a = np.asarray(img).astype(np.float32); H, W = a.shape[:2]
        boxes, dark = detect(a)
        if name in MANUAL: boxes = list(MANUAL[name])
        boxes = [b for b in boxes if not any(overlap(b, e) for e in EXCLUDE.get(name, []))]
        leg = LEGEND.get(name)
        if leg: boxes = [b for b in boxes if not overlap(b, leg)]
        for e in EXTRA.get(name, []):
            boxes = [b for b in boxes if not overlap(b, e)] + [e]
        boxes = [(max(0, x0), max(0, y0), min(W, x1), min(H, y1)) for x0, y0, x1, y1 in boxes]
        lum = a.mean(2)
        red = (a[..., 0] - a[..., 1]) > 80                               # хотын улаан цэг үсэг биш
        sprites, mask_all = [], np.zeros((H, W), bool)
        for (x0, y0, x1, y1) in boxes:
            # үсэг = орчны дэвсгэрээс мэдэгдэхүйц бараан пиксел (хар, хүрэн аль ч өнгийн бичиг). Дэвсгэрийг пиксел бүрт
            # (саарал closing: нарийн бараан зураасыг арилгасан) тооцно — хүрээ хоёр өнгийн бүсийг дамнаж байсан ч зөв
            L = lum[y0:y1, x0:x1]; bg = ndimage.grey_closing(L, size=(13, 13))
            m = (L < bg - 40) & ~red[y0:y1, x0:x1]
            m = ndimage.binary_opening(m, iterations=1) | (m & (L < bg - 80))   # нарийн шуугианыг хасна, тод үсгийг үлдээнэ
            if m.sum() < 15: continue
            # арилгах маск: үсгийн зөөлөн ирмэгийг ч хамруулна (сүүдэр үлдэхгүй)
            mask_all[y0:y1, x0:x1] |= ndimage.binary_dilation((L < bg - 20) & ~red[y0:y1, x0:x1] & ndimage.binary_dilation(m, iterations=3), iterations=2)
            soft = np.clip(ndimage.gaussian_filter(m.astype(np.float32), 0.7) * 1.6, 0, 1)
            halo = np.clip(ndimage.gaussian_filter(ndimage.binary_dilation(m, iterations=3).astype(np.float32), 1.5) * 1.2, 0, 1)
            rgba = np.zeros((y1 - y0, x1 - x0, 4), np.float32)
            rgba[..., :3] = soft[..., None] * np.array([28, 22, 18]) + (1 - soft[..., None]) * 255   # бараан үсэг, цагаан туяа
            rgba[..., 3] = np.maximum(soft, halo * 0.6) * 255
            sprites.append(((x0, y0, x1, y1), rgba, False))
        if leg:
            x0, y0, x1, y1 = leg
            rgba = np.concatenate([a[y0:y1, x0:x1], np.full((y1 - y0, x1 - x0, 1), 255, np.float32)], 2)
            sprites.append((leg, rgba, True))
        # атлас (тавиурын аргаар), 2048 өргөн
        AW, pad, x, y, rowh, place = 2048, 2, 0, 0, 0, []
        for i in sorted(range(len(sprites)), key=lambda i: -sprites[i][1].shape[0]):
            h_, w_ = sprites[i][1].shape[:2]
            if x + w_ + pad > AW: x, y, rowh = 0, y + rowh + pad, 0
            place.append((i, x, y)); x += w_ + pad; rowh = max(rowh, h_)
        AH = y + rowh
        atlas = np.zeros((AH, AW, 4), np.uint8)
        items = [None] * len(sprites)
        for i, px, py in place:
            box, rgba, opaque = sprites[i]; h_, w_ = rgba.shape[:2]
            atlas[py:py + h_, px:px + w_] = np.clip(rgba, 0, 255).astype(np.uint8)
            items[i] = {"box": list(map(int, box)), "rect": [px, py, w_, h_], **({"opaque": True} if opaque else {})}
        Image.fromarray(atlas, "RGBA").save(os.path.join(ROOT, "media", name, "names.png"), optimize=True)
        json.dump({"_comment": "tools/dem/make_names.py — box: газрын зургийн px (x0, y0, x1, y1), rect: атлас дахь px (x, y, w, h)",
                   "atlas": f"media/{name}/names.png", "size": [AW, AH], "items": items},
                  open(os.path.join(ROOT, "media", name, "names.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        # бичгийг арилгасан зураг: үсгийн пикселийг ойрын (үсэг биш) пикселийн өнгөөр нөхөөд зөөлрүүлнэ
        idx = ndimage.distance_transform_edt(mask_all, return_distances=False, return_indices=True)
        filled = a[idx[0], idx[1]]
        blur = np.stack([ndimage.gaussian_filter(filled[..., c], 2.0) for c in range(3)], 2)
        wgt = np.clip(ndimage.gaussian_filter(mask_all.astype(np.float32), 1.0) * 1.5, 0, 1)[..., None]
        clean = a * (1 - wgt) + blur * wgt
        Image.fromarray(np.clip(clean, 0, 255).astype(np.uint8)).save(os.path.join(ROOT, "media", name, "map_table.jpg"), quality=88)
        print(name, f"{len(sprites)} names -> atlas {AW}x{AH}, map_table.jpg")
        dbg = Image.fromarray(np.clip(clean, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(dbg)
        for (box, _, op) in sprites: d.rectangle(box, outline=(0, 120, 255) if op else (255, 0, 255), width=2)
        dbg.save(os.path.join(DEBUG, f"{name}_names.png"))


main(sys.argv[1:] or ["song", "tang"])
