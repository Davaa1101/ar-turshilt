// Дүрийн гарын бугуйн эргэлт (tools/blender/fix_character.py + hand_model.py-ийн гаргасан «Hand_L / Hand_R» объект).
// Амрах байрлалд гар унжсан шуунаас бугуйгаараа урагш нугарч, алга урагш-дээш харна. Гараа өргөж дохиход (Wave, Talk,
// нэмэгддэг Raise, тэдгээрийн холимог) гар ясаа дагаж эргэдэг тул тэр нугалаа хурууг эгц дээш, алгыг хажуу тийш харуулна —
// үүнийг засаж, шуу амрах байрлалаасаа дээш өргөгдөх тусам (1) бугуйн нугалааг тэнийлгэж, (2) гарыг шууны тэнхлэгээр эргүүлж
// алгыг яг дээш харуулна («санал болгож буй» дэлгэсэн гар). Ясны байрлалаас кадр бүр тооцдог тул ямар ч хөдөлгөөнд адилхан.
// Hand объектын эх нь бугуйд, шууны тэнхлэг дээр; эцэг ясных нь (Hand) локал Y = шууны чиглэл; алганы нормаль амрах
// байрлалд — объектын userData.palm (glTF extras, дүрийн тэнхлэгээр).
import * as THREE from 'three';

const Y = new THREE.Vector3(0, 1, 0), a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), u = new THREE.Vector3(),
  axis = new THREE.Vector3(), c = new THREE.Vector3(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), qr = new THREE.Quaternion(), qb = new THREE.Quaternion();

// root: дүрийн үндэс (амрах байрлалдаа байх үед дуудна). Буцаах функцийг кадр бүр AnimationMixer.update-ийн дараа дуудна.
//   range — шууны чиглэлийн босоо бүрэлдэхүүн амрах байрлалаас хэдээр өсөхөд засвар бүрэн болох; max — эргэлтийн дээд хязгаар
//   (градус); unflex — бугуйн нугалааны хэдэн хувийг тэнийлгэх (0..1)
export function makeHandTwist(root, { range = 0.4, max = 110, unflex = 0.85 } = {}) {
  const hands = [], lim = THREE.MathUtils.degToRad(max);
  root.updateMatrixWorld(true);
  // шууны чиглэлийн босоо бүрэлдэхүүн дүрийн өөрийн тэнхлэгээр (дүр эргэсэн, томорсон ч хамаагүй)
  const up = (h) => {
    root.worldToLocal(a.setFromMatrixPosition(h.fore.matrixWorld)); root.worldToLocal(b.setFromMatrixPosition(h.bone.matrixWorld));
    return b.sub(a).normalize().y;
  };
  root.getWorldQuaternion(qr).invert();
  for (const side of ['L', 'R']) {
    const hand = root.getObjectByName('Hand_' + side), bone = hand?.parent, fore = bone?.parent, p = hand?.userData.palm;
    if (!p || !bone?.isBone || !fore?.isBone) continue;
    const h = { hand, bone, fore, q0: hand.quaternion.clone() };
    // алганы нормалийг гарын (эцэг ясны) локал тэнхлэгт шилжүүлнэ
    h.palm = new THREE.Vector3(p[0], p[1], p[2]).applyQuaternion(bone.getWorldQuaternion(qb).premultiply(qr).invert());
    // бугуйн нугалаа: алганы нормаль шууны тэнхлэгээс (локал Y) хазайсан өнцөг; тэнийлгэх тэнхлэг = Y × (нормалийн ⟂ хэсэг)
    h.flex = Math.asin(THREE.MathUtils.clamp(-h.palm.y, -1, 1));
    h.side = new THREE.Vector3(h.palm.x, 0, h.palm.z).normalize(); h.side.set(h.side.z, 0, -h.side.x);
    h.up0 = up(h); hands.push(h);
  }
  return () => {
    if (!hands.length) return;
    root.getWorldQuaternion(qr).invert();
    for (const h of hands) {
      const w = THREE.MathUtils.smoothstep((up(h) - h.up0) / range, 0, 1);
      let ang = 0;
      if (w > 0) {
        h.bone.getWorldQuaternion(qb).premultiply(qr);                 // Hand ясны эргэлт дүрийн тэнхлэгээр
        axis.copy(Y).applyQuaternion(qb);                              // шууны тэнхлэг
        n.copy(h.palm).applyQuaternion(qb); n.addScaledVector(axis, -n.dot(axis));   // алганы нормаль (эргүүлэхээс өмнө), тэнхлэгт ⟂
        u.copy(Y).addScaledVector(axis, -axis.y);                      // «дээш» чиглэл, тэнхлэгт ⟂
        if (u.lengthSq() > 0.03 && n.lengthSq() > 1e-4) ang = THREE.MathUtils.clamp(Math.atan2(axis.dot(c.crossVectors(n, u)), n.dot(u)), -lim, lim) * w;
      }
      h.hand.quaternion.copy(h.q0).premultiply(q2.setFromAxisAngle(h.side, -h.flex * unflex * (lim ? w : 0))).premultiply(q.setFromAxisAngle(Y, ang));
    }
  };
}
