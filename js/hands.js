// Дүрийн гарын бугуйн эргэлт (tools/blender/fix_character.py + hand_model.py-ийн гаргасан «Hand_L / Hand_R» объект).
// Гар тайван унжиж байхад алга бие рүүгээ харна (эрхий хуруу урагш). Хүн гараа өргөж дохихдоо шуугаа эргүүлж алгаа дээш /
// үзэгч рүү харуулдаг — үүнийг ясны хөдөлгөөнөөс тооцож нэмнэ: шуу амрах байрлалаасаа дээш өргөгдөх тусам гарыг (шууны
// үзүүртэй нь хамт) шууны тэнхлэгээр `max` градус хүртэл эргүүлнэ. Ямар ч хөдөлгөөнд (Wave, Talk, нэмэгддэг Raise, тэдгээрийн
// холимог) адилхан ажиллана. Hand объектын эх нь бугуйд, шууны тэнхлэг дээр; эцэг ясных нь (Hand) локал Y тэнхлэг = шууны чиглэл.
import * as THREE from 'three';

const Y = new THREE.Vector3(0, 1, 0), a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Quaternion();

// root: дүрийн үндэс (амрах байрлалдаа байх үед дуудна). Буцаах функцийг кадр бүр AnimationMixer.update-ийн дараа дуудна.
export function makeHandTwist(root, { max = 80, range = 0.45 } = {}) {
  const hands = [];
  root.updateMatrixWorld(true);
  // шууны чиглэлийн босоо бүрэлдэхүүн дүрийн өөрийн тэнхлэгээр (дүр эргэсэн, томорсон ч хамаагүй)
  const up = (h) => {
    root.worldToLocal(a.setFromMatrixPosition(h.fore.matrixWorld)); root.worldToLocal(b.setFromMatrixPosition(h.bone.matrixWorld));
    return b.sub(a).normalize().y;
  };
  for (const [side, sign] of [['L', -1], ['R', 1]]) {
    const hand = root.getObjectByName('Hand_' + side), bone = hand?.parent, fore = bone?.parent;
    if (!hand || !bone?.isBone || !fore?.isBone) continue;
    const h = { hand, bone, fore, sign, q0: hand.quaternion.clone() };
    h.up0 = up(h); hands.push(h);
  }
  return () => {
    for (const h of hands) {
      const w = THREE.MathUtils.smoothstep((up(h) - h.up0) / range, 0, 1);
      h.hand.quaternion.copy(h.q0).premultiply(q.setFromAxisAngle(Y, h.sign * w * THREE.MathUtils.degToRad(max)));
    }
  };
}
