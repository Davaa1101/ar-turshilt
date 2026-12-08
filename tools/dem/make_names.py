# Ширээн газрын зургийн нэрс (js/mapboard.js): сурах бичгийн зурагт хэвлэсэн нэр бүрийг (хүрээ, бичиг, төрөл) жагсааж,
#   1. media/<нэр>/names.json — нэр бүрийн хүрээ (газрын зургийн px), бичиг, төрөл; тайлбарын хайрцаг;
#   2. media/<нэр>/map_table.jpg — тэдгээр бичгийг арилгасан (ойрын өнгөөр нөхсөн) газрын зураг, ширээн дээрх дэвсгэр.
# Хөтөч нэр бүрийг тод фонтоор (бараан үсэг, цагаан хүрээ) шинээр зурж, газрын товгороос 2 см дээр, үзэгч рүү хазайлган
# хөвүүлнэ — сурах бичгийн бүдэг жижиг үсгээс хамаагүй уншигдана. Босоо самбар эх зургаа хэвээр.
#   python tools/dem/make_names.py [song|tang]   (PIL, numpy, scipy) -> шалгах: .cache/dem/debug/<нэр>_names.png
# Төрөл (kind): country (улс), region (бүс нутаг, уул), city (хот), sea (тэнгис), river (мөрөн) — хэмжээ, өнгө нь өөр.
# Сонголтоор (dx, dy): шинэ (томорсон) бичиг бие биентэйгээ давхцахгүйн тулд байрлалыг зөөх px; бичгийг арилгах хүрээ хэвээр.
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DEBUG = os.path.join(ROOT, ".cache", "dem", "debug"); os.makedirs(DEBUG, exist_ok=True)
# (x0, y0, x1, y1) газрын зургийн бүтэн нягтын px, бичиг, төрөл
NAMES = {
    "tang": [
        ((855, 40, 1285, 85), "Зүүн Түрэгийн хаант улс", "country"),
        ((450, 70, 714, 106), "Туркестан", "region"),
        ((742, 112, 872, 142), "Дуньхуан", "city"),
        ((30, 343, 139, 380), "Согд", "region"),
        ((1228, 196, 1314, 228), "Юнан", "city", (22, -10)),
        ((1255, 248, 1377, 278), "Тайюань", "city", (34, -6)),
        ((1200, 290, 1337, 322), "Лунмынь", "city", (-34, 4)),
        ((1300, 336, 1377, 366), "Лоян", "city", (30, 6)),
        ((1050, 392, 1168, 448), "Чанань (Сиань)", "city", (-24, -6)),
        ((1196, 424, 1312, 446), "Хөх мөрөн", "river", (8, 0)),
        ((1396, 412, 1517, 442), "Ханчжоу", "city"),
        ((1216, 478, 1397, 532), "Тан улс", "country"),
        ((618, 576, 730, 610), "Төвөд", "region"),
        ((1256, 681, 1387, 714), "Гуанчжоу", "city"),
        ((430, 745, 585, 825), "Гималай", "region"),
        ((350, 900, 488, 950), "Энэтхэг", "region"),
        ((1140, 840, 1245, 985), "Аннам", "region"),
        ((1528, 276, 1700, 310), "Шар тэнгис", "sea"),
        ((1583, 554, 1700, 622), "Дорнод тэнгис", "sea"),
        ((1460, 810, 1567, 882), "Өмнөд тэнгис", "sea"),
    ],
    "song": [
        ((622, 90, 738, 114), "Хятан улс", "country"),
        ((166, 220, 291, 249), "Тангуд улс", "country"),
        ((333, 193, 422, 224), "Шар мөрөн", "river"),
        ((848, 183, 948, 272), "Солонгос", "region"),
        ((494, 366, 588, 391), "Кайфын", "city", (34, -14)),
        ((438, 428, 554, 461), "Сүн улс", "country", (-20, 10)),
        ((36, 508, 120, 537), "Төвөд", "region"),
        ((177, 703, 255, 733), "Дали", "region"),
        ((681, 528, 770, 550), "Ханжоу", "city"),
        ((677, 661, 768, 686), "Фучжоу", "city", (-34, 0)),
        ((794, 667, 878, 687), "Тайвань", "region", (22, 8)),
        ((494, 755, 598, 784), "Гуанжоу", "city"),
        ((459, 942, 560, 962), "Хайнань", "region"),
        ((728, 312, 870, 342), "Шар тэнгис", "sea"),
    ],
}
# Тайлбарын хайрцаг: хөтөч тод зурж хөвүүлнэ (эх хайрцгийг зурагнаас арилгахгүй — доор нь нуугдана)
LEGEND = {"tang": {"box": (0, 922, 348, 1064), "title": "Тан улсын газар",
                   "rows": [["#9bbf45", "Үндсэн газар нутаг"], ["#8b4a5c", "Эзэлсэн газар нутаг"], ["dot:#e53935", "Хот"]]}}


def main(names):
    for name in names:
        img = Image.open(os.path.join(ROOT, "media", name, "map.jpg")).convert("RGB")
        a = np.asarray(img).astype(np.float32); H, W = a.shape[:2]
        lum = a.mean(2)
        red = (a[..., 0] - a[..., 1]) > 80                               # хотын улаан цэг үсэг биш
        mask_all = np.zeros((H, W), bool); items = []
        for (box, text, kind, *off) in NAMES[name]:
            x0, y0, x1, y1 = max(0, box[0]), max(0, box[1]), min(W, box[2]), min(H, box[3])
            # үсэг = орчны дэвсгэрээс (саарал closing — нарийн бараан зураасыг арилгасан) мэдэгдэхүйц бараан пиксел
            L = lum[y0:y1, x0:x1]; bg = ndimage.grey_closing(L, size=(13, 13))
            m = (L < bg - (18 if kind == "sea" else 40)) & ~red[y0:y1, x0:x1]   # тэнгисийн бичиг (ногоовтор) бүдэг
            m = ndimage.binary_opening(m, iterations=1) | (m & (L < bg - (30 if kind == "sea" else 80)))
            mask_all[y0:y1, x0:x1] |= ndimage.binary_dilation((L < bg - (10 if kind == "sea" else 20)) & ~red[y0:y1, x0:x1] & ndimage.binary_dilation(m, iterations=3), iterations=2)
            items.append({"box": [x0, y0, x1, y1], "text": text, "kind": kind, **({"offset": list(off[0])} if off else {})})
        leg = LEGEND.get(name)
        if leg: items.append({"box": list(leg["box"]), "legend": {"title": leg["title"], "rows": leg["rows"]}})
        json.dump({"_comment": "tools/dem/make_names.py — box: газрын зургийн px (x0, y0, x1, y1); хөтөч бичгийг шинээр зурна",
                   "items": items}, open(os.path.join(ROOT, "media", name, "names.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        # бичгийг арилгасан зураг: үсгийн пикселийг ойрын (үсэг биш) пикселийн өнгөөр нөхөөд зөөлрүүлнэ
        idx = ndimage.distance_transform_edt(mask_all, return_distances=False, return_indices=True)
        filled = a[idx[0], idx[1]]
        blur = np.stack([ndimage.gaussian_filter(filled[..., c], 2.0) for c in range(3)], 2)
        wgt = np.clip(ndimage.gaussian_filter(mask_all.astype(np.float32), 1.0) * 1.5, 0, 1)[..., None]
        clean = a * (1 - wgt) + blur * wgt
        Image.fromarray(np.clip(clean, 0, 255).astype(np.uint8)).save(os.path.join(ROOT, "media", name, "map_table.jpg"), quality=88)
        print(name, f"{len(items)} names -> names.json, map_table.jpg")
        dbg = Image.fromarray(np.clip(clean, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(dbg)
        for it in items: d.rectangle(it["box"], outline=(0, 120, 255) if "legend" in it else (255, 0, 255), width=2)
        dbg.save(os.path.join(DEBUG, f"{name}_names.png"))


main(sys.argv[1:] or ["song", "tang"])
