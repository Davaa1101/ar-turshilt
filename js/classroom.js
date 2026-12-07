// Ангийн горим: багшийн хуудас (teacher.html) ▶ / ⏸ / ⏭ дарахад бүх төхөөрөмж (Quest шил, таблет, утас) зэрэг явна.
// WebRTC (PeerJS): эхлээд peerjs.com-ийн нийтийн серверээр бие биенээ олж, дараа нь мэдээлэл сургуулийн Wi-Fi-аар
// төхөөрөмж хооронд шууд дамжина (хэдхэн мс). Багш = "ar-turshilt-<код>", бусад нь түүн рүү холбогдоно.
//   Багш → төхөөрөмж: { type: 'state', t, playing, sound }  (секунд тутам + өөрчлөгдөх бүрт)
//                     { type: 'recalibrate' }               (бүх шилийг A, B тэмдгээр дахин тааруулах)
//   Төхөөрөмж → багш: { type: 'status', device, calibrated }
//   Төхөөрөмж → багш → бүгд: { type: 'props', layout }  (Quest-ийн X-ээр байрлуулсан үзмэр; багш хадгалж шинэ төхөөрөмжид дахин илгээнэ)
const PEERJS = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
export const PREFIX = 'ar-turshilt-';

let peerLib = null;
export function loadPeer() {
  return (peerLib ||= new Promise((ok, no) => {
    if (window.Peer) return ok(window.Peer);
    const s = document.createElement('script');
    s.src = PEERJS; s.onload = () => ok(window.Peer); s.onerror = () => no(new Error('peerjs'));
    document.head.appendChild(s);
  }));
}

// Төхөөрөмжийн тал: багш руу холбогдож, тасарвал 3 сек тутам дахин оролдоно.
export function joinClass(room, { onState, onCommand, onStatus } = {}) {
  let peer = null, conn = null, retry = 0, last = 0, status = '';
  const setStatus = (s) => { if (s !== status) { status = s; onStatus?.(s); } };
  const later = () => { clearTimeout(retry); retry = setTimeout(connect, 3000); };
  function connect() {
    if (!peer || peer.destroyed) return;
    if (peer.disconnected) { try { peer.reconnect(); } catch { /* дараагийн удаа */ } later(); return; }
    try { conn?.close(); } catch { /* хуучин холболт */ }
    conn = peer.connect(PREFIX + room, { reliable: true });
    conn.on('open', () => { setStatus('connected'); last = performance.now(); api.onOpen?.(); });
    conn.on('data', (m) => {
      last = performance.now();
      if (m?.type === 'state') onState?.(m); else if (m) onCommand?.(m);
    });
    conn.on('close', () => { setStatus('waiting'); later(); });
    conn.on('error', () => { setStatus('waiting'); later(); });
  }
  // Багшаас 6 сек мэдээ ирэхгүй бол холболт тасарсан гэж үзнэ
  setInterval(() => { if (status === 'connected' && performance.now() - last > 6000) { setStatus('waiting'); connect(); } }, 2000);
  setStatus('waiting');
  loadPeer().then((Peer) => {
    peer = new Peer();
    peer.on('open', connect);
    peer.on('disconnected', later);
    peer.on('error', (e) => {
      // peer-unavailable = багшийн хуудас хараахан нээгдээгүй; бусад нь сүлжээний алдаа
      setStatus(e?.type === 'peer-unavailable' ? 'waiting' : 'offline');
      later();
    });
  }).catch(() => setStatus('offline'));
  const api = {
    send(m) { if (conn?.open) try { conn.send(m); } catch { /* тасарсан */ } },
    get status() { return status; },
    onOpen: null,
  };
  return api;
}

// Багшийн тал: "ar-turshilt-<код>" нэрээр нээж, холбогдсон бүх төхөөрөмжид төлөв илгээнэ.
export async function hostClass(room, { getState, onDevices, onStatus, sticky = {}, onRelay } = {}) {
  const Peer = await loadPeer();
  const conns = new Map();   // conn -> { device, calibrated }
  const report = () => onDevices?.([...conns.values()]);
  let peer = null, timer = 0;
  // Хуудсыг дахин ачаалахад хуучин холболт серверт хэсэг хугацаанд үлддэг тул код "эзлэгдсэн" гэвэл 5 сек тутам дахин оролдоно
  function create() {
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
      c.on('open', () => { c.send(getState()); Object.values(sticky).forEach((m) => { try { c.send(m); } catch { /* */ } }); report(); });
      c.on('data', (m) => {
        if (m?.type === 'status') { conns.set(c, { device: m.device || '?', calibrated: !!m.calibrated }); report(); }
        else if (m?.type === 'props' && m.layout) { sticky.props = m; onRelay?.(m); send(m); }   // бүх төхөөрөмжид
      });
      c.on('close', () => { conns.delete(c); report(); });
      c.on('error', () => { conns.delete(c); report(); });
    });
  }
  create();
  const send = (m) => conns.forEach((_, c) => { if (c.open) try { c.send(m); } catch { /* */ } });
  setInterval(() => send(getState()), 1000);
  return { send, broadcast: () => send(getState()), get peer() { return peer; }, get count() { return conns.size; } };
}
