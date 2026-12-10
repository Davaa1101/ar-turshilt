// Ангийн горим: багшийн хуудас (teacher.html) ▶ / ⏸ / ⏭ дарахад бүх төхөөрөмж (Quest шил, таблет, утас) зэрэг явна.
// Хоёр замаар зэрэг холбогдоно:
//   1) WebRTC (PeerJS): peerjs.com-ийн нийтийн серверээр бие биенээ олж, дараа нь Wi-Fi-аар шууд (хэдхэн мс).
//   2) MQTT серверээр дамжуулах (broker.emqx.io / broker.hivemq.com, WebSocket): Wi-Fi төхөөрөмжүүдийг хооронд нь
//      хаасан (client isolation), эсвэл өөр сүлжээнд байсан ч интернет л байвал ажиллана. Саатлыг ping-ээр хэмжиж нөхнө.
//   Шууд холболт ажиллаж байвал түүнийг илүүд үзнэ (сервер давхар ирсэн төлөвийг үл тооно).
// Багш = "ar-turshilt-<код>" (PeerJS), MQTT сэдэв = "ar-turshilt/v1/<код>/...".
//   Багш → төхөөрөмж: { type: 'state', t, playing, sound }  (секунд тутам + өөрчлөгдөх бүрт)
//                     { type: 'recalibrate' }               (бүх шилийг A, B тэмдгээр дахин тааруулах)
//   Төхөөрөмж → багш: { type: 'status', id, device, calibrated }
//   Төхөөрөмж → багш → бүгд: { type: 'props', layout }  (Quest-ийн X-ээр байрлуулсан үзмэр; багш хадгалж шинэ төхөөрөмжид дахин илгээнэ)
const PEERJS = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
const MQTTJS = 'https://cdn.jsdelivr.net/npm/mqtt@5.10.1/dist/mqtt.min.js';
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
export const PREFIX = 'ar-turshilt-';

const script = (src, name) => new Promise((ok, no) => {
  if (window[name]) return ok(window[name]);
  const s = document.createElement('script');
  s.src = src; s.onload = () => ok(window[name]); s.onerror = () => no(new Error(name));
  document.head.appendChild(s);
});
let peerLib = null, mqttLib = null;
export function loadPeer() { return (peerLib ||= script(PEERJS, 'Peer')); }
function loadMqtt() { return (mqttLib ||= script(MQTTJS, 'mqtt')); }

// MQTT холболт: эхний сервер 8 сек-д холбогдохгүй бол дараагийнх руу шилжинэ; тасарвал mqtt.js өөрөө дахин холбогдоно
function relay(room, subs, onMessage, onUp) {
  const base = `ar-turshilt/v1/${room}/`;
  let client = null, idx = 0, timer = 0;
  const api = {
    pub(sub, m, retain = false) { if (client?.connected) try { client.publish(base + sub, JSON.stringify(m), { qos: 0, retain }); } catch { /* */ } },
    get connected() { return !!client?.connected; },
  };
  loadMqtt().then((mqtt) => {
    const start = () => {
      clearTimeout(timer);
      const c = client = mqtt.connect(BROKERS[idx % BROKERS.length], {
        clientId: 'art-' + Math.random().toString(36).slice(2, 12), reconnectPeriod: 3000, connectTimeout: 8000, clean: true, keepalive: 30 });
      c.on('connect', () => { clearTimeout(timer); c.subscribe(subs.map((t) => base + t)); onUp?.(true); });
      c.on('message', (topic, payload) => { try { onMessage(topic.slice(base.length), JSON.parse(payload.toString())); } catch { /* буруу мессеж */ } });
      c.on('close', () => onUp?.(false));
      timer = setTimeout(() => { if (!c.connected) { c.end(true); idx++; start(); } }, 9000);   // дараагийн сервер
    };
    start();
  }).catch(() => onUp?.(false));
  return api;
}

// Төхөөрөмжийн тал: багш руу холбогдож, тасарвал 3 сек тутам дахин оролдоно.
export function joinClass(room, { onState, onCommand, onStatus } = {}) {
  let peer = null, conn = null, retry = 0, last = 0, status = '', lastP2P = 0, lastSeq = { sid: null, n: -1 };
  let lastStatusMsg = null, lat = 0.25;   // серверээр дамжих нэг талын саатал (сек), ping-ээр шинэчлэгдэнэ
  const id = 'd-' + Math.random().toString(36).slice(2, 10);
  const setStatus = (s) => { if (s !== status) { status = s; onStatus?.(s); } };
  const later = () => { clearTimeout(retry); retry = setTimeout(connect, 3000); };
  const fresh = (m) => {   // давхар ирсэн (шууд + сервер) эсвэл хуучирсан төлөвийг алгасна
    if (m.sid == null) return true;
    if (m.sid !== lastSeq.sid) { lastSeq = { sid: m.sid, n: m.seq ?? 0 }; return true; }
    if ((m.seq ?? 0) <= lastSeq.n) return false;
    lastSeq.n = m.seq ?? 0; return true;
  };
  const handle = (m, viaRelay) => {
    last = performance.now();
    if (m?.type === 'state') {
      if (viaRelay && performance.now() - lastP2P < 2500) return;   // шууд холболт ажиллаж байна
      if (!viaRelay) lastP2P = performance.now();
      if (!fresh(m)) return;
      setStatus('connected');
      onState?.({ ...m, lat: viaRelay ? lat : 0.08 });
    } else if (m) onCommand?.(m);
  };
  function connect() {
    if (!peer || peer.destroyed) return;
    if (peer.disconnected) { try { peer.reconnect(); } catch { /* дараагийн удаа */ } later(); return; }
    try { conn?.close(); } catch { /* хуучин холболт */ }
    conn = peer.connect(PREFIX + room, { reliable: true });
    conn.on('open', () => { last = performance.now(); api.onOpen?.(); });
    conn.on('data', (m) => handle(m, false));
    conn.on('close', later);
    conn.on('error', later);
  }
  // Багшаас 6 сек мэдээ ирэхгүй бол холболт тасарсан гэж үзнэ
  setInterval(() => { if (status === 'connected' && performance.now() - last > 6000) { setStatus('waiting'); connect(); } }, 2000);
  setStatus('waiting');
  // ?nop2p — шууд холболтгүйгээр (зөвхөн MQTT) турших
  (new URLSearchParams(location.search).has('nop2p') ? Promise.reject(new Error('nop2p')) : loadPeer()).then((Peer) => {
    peer = new Peer();
    peer.on('open', connect);
    peer.on('disconnected', later);
    peer.on('error', () => later());   // peer-unavailable = багшийн хуудас хараахан нээгдээгүй
  }).catch(() => { /* MQTT-ээр үргэлжилнэ */ });
  // MQTT: төлөв, команд, үзмэрийн байрлал; ping-ээр саатлыг хэмжинэ
  const r = relay(room, ['state', 'cmd', 'props', 'pong/' + id], (sub, m) => {
    if (sub === 'state') handle(m, true);
    else if (sub.startsWith('pong/')) { const rtt = (performance.now() - m.ts) / 1000; if (rtt > 0 && rtt < 5) lat = lat * 0.6 + (rtt / 2) * 0.4; }
    else handle(m, true);
  }, (up) => { if (up) { api.onOpen?.(); } });
  setInterval(() => {
    r.pub('up', { type: 'ping', id, ts: performance.now() });
    if (lastStatusMsg) r.pub('status/' + id, lastStatusMsg);   // багш төхөөрөмжийг тоолохын тулд
  }, 4000);
  const api = {
    send(m) {
      if (m?.type === 'status') { m = { ...m, id }; lastStatusMsg = m; r.pub('status/' + id, m); }
      else r.pub('up', m);
      if (conn?.open) try { conn.send(m); } catch { /* тасарсан */ }
    },
    get status() { return status; },
    onOpen: null,
  };
  return api;
}

// Багшийн тал: "ar-turshilt-<код>" нэрээр нээж, холбогдсон бүх төхөөрөмжид төлөв илгээнэ (шууд + MQTT).
export async function hostClass(room, { getState, onDevices, onStatus, onRelayStatus, sticky = {}, onRelay } = {}) {
  const conns = new Map();     // PeerJS conn -> { id, device, calibrated }
  const relayDev = new Map();  // id -> { device, calibrated, t }  (MQTT-ээр)
  const sid = Math.random().toString(36).slice(2, 8); let seq = 0;
  const report = () => {
    const all = new Map();
    for (const [c, d] of conns) all.set(d.id || c.peer, d);
    const now = performance.now();
    for (const [id, d] of relayDev) if (now - d.t < 10000) all.set(id, d);
    onDevices?.([...all.values()]);
  };
  const stamp = (m) => (m?.type === 'state' ? { ...m, sid, seq: ++seq } : m);
  const fromDevice = (m, viaConn) => {
    if (m?.type === 'props' && m.layout) { sticky.props = m; onRelay?.(m); send(m); }
    else if (m?.type === 'status' && viaConn) { conns.set(viaConn, { id: m.id, device: m.device || '?', calibrated: !!m.calibrated }); report(); }
  };
  // MQTT
  const r = relay(room, ['status/+', 'up'], (sub, m) => {
    if (sub.startsWith('status/')) { relayDev.set(sub.slice(7), { device: m.device || '?', calibrated: !!m.calibrated, t: performance.now() }); report(); }
    else if (m?.type === 'ping' && m.id) r.pub('pong/' + m.id, { ts: m.ts });
    else fromDevice(m, null);
  }, (up) => {
    onRelayStatus?.(up);
    if (up) { r.pub('state', stamp(getState())); if (sticky.props) r.pub('props', sticky.props, true); }
  });
  setInterval(report, 3000);   // MQTT-ээр сураг тасарсан төхөөрөмжийг хасна
  const send = (m) => {
    m = stamp(m);
    conns.forEach((_, c) => { if (c.open) try { c.send(m); } catch { /* */ } });
    if (m?.type === 'state') r.pub('state', m);
    else if (m?.type === 'props') r.pub('props', m, true);   // retain: шинэ төхөөрөмжид шууд очно
    else r.pub('cmd', m);
  };
  // PeerJS
  let peer = null, timer = 0;
  try {
    const Peer = await loadPeer();
    // Хуудсыг дахин ачаалахад хуучин холболт серверт хэсэг хугацаанд үлддэг тул код "эзлэгдсэн" гэвэл 5 сек тутам дахин оролдоно
    const create = () => {
      clearTimeout(timer);
      peer = new Peer(PREFIX + room);
      peer.on('open', () => onStatus?.('open'));
      peer.on('error', (e) => {
        if (e?.type === 'unavailable-id') { onStatus?.('taken'); peer.destroy(); timer = setTimeout(create, 5000); return; }
        onStatus?.('offline:' + (e?.type || ''));
        if (peer.destroyed) timer = setTimeout(create, 5000);
      });
      peer.on('disconnected', () => {
        if (peer.destroyed) return;
        onStatus?.('reconnecting');
        timer = setTimeout(() => { if (!peer.destroyed && peer.disconnected) try { peer.reconnect(); } catch { create(); } }, 1500);
      });
      peer.on('connection', (c) => {
        conns.set(c, { device: '?', calibrated: false });
        c.on('open', () => { c.send(stamp(getState())); Object.values(sticky).forEach((m) => { try { c.send(m); } catch { /* */ } }); report(); });
        c.on('data', (m) => fromDevice(m, c));
        c.on('close', () => { conns.delete(c); report(); });
        c.on('error', () => { conns.delete(c); report(); });
      });
    };
    create();
  } catch { onStatus?.('offline:peerjs'); }
  setInterval(() => send(getState()), 1000);
  return { send, broadcast: () => send(getState()), get peer() { return peer; }, get count() { return conns.size; } };
}
