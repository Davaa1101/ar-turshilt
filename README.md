# AR туршилт: Монгол гэр

Утасны хөтчөөр нээгээд Монгол гэрийн 3D загварыг камераар өрөөндөө харах туршилт. Апп суулгах шаардлагагүй.

## Хуудсууд

| Хуудас | Юу хийдэг | Хаана ажиллах |
|---|---|---|
| `index.html` | `<model-viewer>`-ээр 3D харуулж, AR горим нээнэ | iPhone (Safari, AR Quick Look), Android (Chrome, WebXR / Scene Viewer), компьютер (зөвхөн 3D + QR код) |
| `place.html` | three.js + WebXR hit-test: шалан дээр дарах бүрт гэр тавина | Android Chrome (ARCore-той утас) |

iOS дээр USDZ файлыг `<model-viewer>` `.glb`-ээс автоматаар үүсгэдэг тул тусад нь бэлдэх шаардлагагүй.

## 3D модел

`models/ger.glb`-ийг `tools/make-ger.mjs` скрипт ямар ч dependency-гүйгээр үүсгэнэ:

```bash
node tools/make-ger.mjs
```

Өөр модел ашиглах бол `.glb` файлаа `models/` хавтсанд хийгээд `index.html` болон `place.html` доторх замыг солино.

## Локал дээр турших

```bash
npx http-server -p 8080
```

Android утсыг USB-ээр холбоод `adb reverse tcp:8080 tcp:8080` ажиллуулбал утасны Chrome-оос `http://localhost:8080` нээж WebXR туршиж болно.

## GitHub Pages

Repo-гийн **Settings → Pages → Build and deployment → Deploy from a branch → `main` / root** сонгоно. Хэдэн минутын дараа `https://<username>.github.io/<repo>/` хаягаар HTTPS-ээр нээгдэнэ. WebXR болон камер зөвхөн HTTPS дээр ажилладаг тул GitHub Pages яг тохирно.
