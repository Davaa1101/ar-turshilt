# AR туршилт: Монгол гэр

Утасны хөтчөөр нээгээд Монгол гэрийн 3D загварыг камераар өрөөндөө харах туршилт. Апп суулгах шаардлагагүй.

## Хуудсууд

| Хуудас | Юу хийдэг | Хаана ажиллах |
|---|---|---|
| `index.html` | Нээгдэнгүүт камерын зөвшөөрөл хүсэж, камерын дүрс дээр гэрийг шууд харуулна. Гироскопоор утас эргэхэд гэр байрандаа үлдэнэ (3DoF). «Шалан дээр тавих (AR)» товч жинхэнэ AR нээнэ | Бүх утас (камер + three.js). Жинхэнэ AR: Android Chrome дээр WebXR hit-test, iPhone дээр AR Quick Look, бусад Android дээр Scene Viewer |
| `viewer.html` | `<model-viewer>`-ээр энгийн 3D харагдац | Бүх төхөөрөмж |

- Жинхэнэ (шалан дээр тогтдог) AR-ийг браузерийн дүрмээр зөвхөн товч дарж эхлүүлж болно.
- iOS дээр USDZ-ийг `<model-viewer>` `.glb`-ээс автоматаар үүсгэнэ.
- iPhone дээр гироскоп ашиглахад дэлгэц дээр нэг удаа дарах шаардлагатай (Apple-ийн зөвшөөрлийн дүрэм).
- Messenger, Facebook зэрэг апп доторх хөтөч камер нээж чадахгүй. Хуудсыг Safari / Chrome-оор нээнэ.
- `?debug` параметр нэмбэл `window.__ar`-аар дотоод төлөвийг шалгаж болно.

## 3D модел

`models/ger.glb`-ийг `tools/make-ger.mjs` скрипт ямар ч dependency-гүйгээр үүсгэнэ:

```bash
node tools/make-ger.mjs
```

Өөр модел ашиглах бол `.glb` файлаа `models/` хавтсанд хийгээд `index.html` болон `viewer.html` доторх `models/ger.glb` замыг солино.

## Локал дээр турших

```bash
node tools/serve.mjs 8080
```

Android утсыг USB-ээр холбоод `adb reverse tcp:8080 tcp:8080` ажиллуулбал утасны Chrome-оос `http://localhost:8080` нээж WebXR туршиж болно.

## GitHub Pages

Repo-гийн **Settings → Pages → Build and deployment → Deploy from a branch → `main` / root** сонгоно. Хэдэн минутын дараа `https://<username>.github.io/<repo>/` хаягаар HTTPS-ээр нээгдэнэ. WebXR болон камер зөвхөн HTTPS дээр ажилладаг тул GitHub Pages яг тохирно.
