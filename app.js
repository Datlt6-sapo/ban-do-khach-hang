'use strict';
const CFG = window.SAPO_CONFIG, AREAS = window.SAPO_AREAS.features;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fold = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
const httpUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };
const params = new URLSearchParams(location.search), DEMO = params.has('demo');

const P = {
  pin:'<path d="M12 21s-7-6.200-7-11.500a7 7 0 0 1 14 0C19 14.800 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.500"/>',
  map:'<path d="M9 4 3 6.500v13.500l6-2.500 6 2.500 6-2.500V4l-6 2.500L9 4zM9 4v13.500M15 6.500V20"/>',
  users:'<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20c0-3.600 2.900-6 6.500-6s6.500 2.400 6.500 6M16 4.800a3.500 3.500 0 0 1 0 6.400M18 14.500c2.200.8 3.500 2.800 3.500 5.500"/>',
  shield:'<path d="M12 3 4.500 6v5.500c0 4.500 3.200 7.800 7.500 9.500 4.300-1.700 7.500-5 7.500-9.500V6L12 3z"/><path d="m8.800 12 2.300 2.300 4.200-4.500"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', search:'<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>', x:'<path d="m6 6 12 12M18 6 6 18"/>',
  target:'<circle cx="12" cy="12" r="6.500"/><circle cx="12" cy="12" r="1.500"/><path d="M12 2v3.500M12 18.500V22M2 12h3.500M18.500 12H22"/>',
  layers:'<path d="m12 3 9 5-9 5-9-5 9-5zM3 12.500l9 5 9-5"/>', expand:'<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>',
  fnb:'<path d="M5 9h12v5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5V9zM17 10.500h1.500a2.500 2.500 0 0 1 0 5H17M9 3v3M13 3v3"/>',
  retail:'<path d="M5 8h14l1 12H4L5 8zM8.500 8a3.500 3.500 0 0 1 7 0"/>',
  service:'<path d="m14.500 6.500 3-3a5 5 0 0 1-6.300 6.300L5 16v3h3l6.200-6.200a5 5 0 0 0 6.300-6.300l-3 3-3-3z"/>',
  other:'<path d="M4 10v10h16V10M3 10l2-6h14l2 6H3zM10 20v-5h4v5"/>',
};
const ic = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;
const kind = c => { const f = fold(c); return f.startsWith('fnb') || f.includes('an uong') ? 'fnb' : f.startsWith('ban le') ? 'retail' : f.startsWith('dich vu') ? 'service' : 'other'; };

const state = { places: [], view: 'map', area: AREAS.some(a => a.properties.id === params.get('tinh')) ? params.get('tinh') : '', cat: '', q: (params.get('tim') || '').slice(0, 60), sel: null, origin: null, status: 'loading' };
let map, ready = false, markers = new Map(), originMarker;

/* ---------- địa lý ---------- */
const inRing = (x, y, r) => { let k = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [a, b] = r[i], [c, d] = r[j]; if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) k = !k; } return k; };
const areaAt = (lng, lat) => AREAS.find(f => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).some(p => inRing(lng, lat, p[0])))?.properties.id || nearArea(lng, lat);
// Ranh giới chỉ gần đúng: điểm sát bờ biển lệch ra ngoài dưới 5 km vẫn tính vào tỉnh gần nhất.
function nearArea(lng, lat) {
  let best = 5, id = '';
  for (const f of AREAS) for (const p of f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) for (const [x, y] of p[0]) { const d = km({ lat, lng }, { lat: y, lng: x }); if (d < best) { best = d; id = f.properties.id; } }
  return id;
}
const areaByName = n => { const f = fold(n).replace(/dac lac|daklak/, 'dak lak'); return AREAS.find(a => f.includes(fold(a.properties.name)))?.properties.id || ''; };
const areaOf = id => AREAS.find(a => a.properties.id === id)?.properties;
const km = (a, b) => { const r = Math.PI / 180, s = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(s)); };
const kmText = d => d < 1 ? `${Math.round(d * 1000)} m` : `${d.toFixed(1).replace('.', ',')} km`;
const boundsOf = id => { const b = (id ? AREAS.filter(a => a.properties.id === id) : AREAS).map(a => a.properties.bbox); return [[Math.min(...b.map(v => v[0])), Math.min(...b.map(v => v[1]))], [Math.max(...b.map(v => v[2])), Math.max(...b.map(v => v[3]))]]; };

/* ---------- dữ liệu ---------- */
function clean(p) {
  const lat = parseFloat(String(p.lat).replace(',', '.')), lng = parseFloat(String(p.lng).replace(',', '.'));
  if (!p.name || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) return null;
  const area = areaByName(p.province) || areaAt(lng, lat);
  if (!area) return null; // ngoài 4 địa bàn
  const photos = (Array.isArray(p.photos) ? p.photos : []).map(httpUrl).filter(Boolean);
  const cat = String(p.category || 'Khác');
  const videos = (Array.isArray(p.videos) ? p.videos : []).filter(v => /^[\w-]{20,}$/.test(v));
  return { ...p, videos, id: String(p.id), name: String(p.name), category: cat, kind: kind(cat), lat, lng, area, photos, hay: fold([p.name, p.trade, p.brand, p.product, p.address, p.description, p.before, cat, areaOf(area).name].join(' ')) };
}
async function load() {
  try {
    const url = DEMO ? 'data/places-demo.json' : CFG.API_URL || 'data/places.json';
    const r = await fetch(url, { cache: 'no-store' }), d = await r.json();
    if (!r.ok || !d.ok) throw Error(d.error || r.status);
    state.places = d.places.map(clean).filter(Boolean);
    const skipped = d.places.length - state.places.length;
    if (skipped) console.warn(`Bỏ qua ${skipped} địa điểm thiếu tọa độ hoặc nằm ngoài 4 địa bàn.`);
    state.status = 'ok';
  } catch (e) { console.error('Không tải được dữ liệu:', e); state.status = 'error'; }
  render();
}
const visible = () => {
  const q = fold(state.q);
  const l = state.places.filter(p => (!state.area || p.area === state.area) && (!state.cat || p.category === state.cat) && p.hay.includes(q));
  return state.origin ? l.map(p => ({ ...p, dist: km(state.origin, p) })).sort((a, b) => a.dist - b.dist) : l;
};

/* ---------- hiển thị ---------- */
function render() {
  const { view, area, status, places } = state, list = visible(), isMap = view === 'map', A = areaOf(area);
  if (state.sel && !list.some(p => p.id === state.sel)) state.sel = null;
  document.title = `Sapo Map · ${A ? A.name : 'Gia Lai – Đắk Lắk – Bình Định – Phú Yên'}`;
  $('title').innerHTML = view === 'admin' ? 'Quản trị <em>an toàn.</em>' : `Khách hàng Sapo <em>${A ? 'tại ' + A.name : 'trên 4 địa bàn'}.</em>`;
  $('subtitle').textContent = view === 'admin' ? 'Cách dữ liệu được kiểm duyệt trước khi công khai.' : 'Tìm cửa hàng đang dùng Sapo gần bất kỳ địa chỉ nào.';
  $('wsArea').textContent = A ? A.name : '4 địa bàn';
  document.querySelectorAll('[data-view]').forEach(b => { b.classList.toggle('on', b.dataset.view === view); b.dataset.view === view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); });
  $('explorer').hidden = $('stats').hidden = view === 'admin'; $('admin').hidden = view !== 'admin';
  $('explorer').classList.toggle('only-list', view === 'list');
  $('connDot').className = 'dot ' + ({ ok: DEMO || CFG.API_URL ? 'ok' : '', error: 'bad' }[status] || '');
  $('connText').textContent = { ok: DEMO ? 'Dữ liệu mẫu' : CFG.API_URL ? 'Đã kết nối dữ liệu' : 'Chưa nối Google Sheet', error: 'Lỗi kết nối dữ liệu', loading: 'Đang tải dữ liệu' }[status];
  $('addBtn').href = 'submit/' + (area ? `?tinh=${area}` : '');

  const n = id => status === 'ok' ? places.filter(p => !id || p.area === id).length : '–';
  const cards = [{ id: '', name: 'Tất cả', color: '#14283b' }, ...AREAS.map(a => a.properties)];
  $('stats').innerHTML = cards.map(c => `<button class="stat ${c.id === area ? 'on' : ''}" style="--c:${c.color}" data-area="${c.id}" aria-pressed="${c.id === area}"><span>${c.name}</span><b>${n(c.id)}</b></button>`).join('');
  $('sideAreas').innerHTML = cards.map(c => `<button class="${c.id === area ? 'on' : ''}" data-area="${c.id}"><i style="background:${c.id ? c.color : '#fff'}"></i>${c.name}<em>${n(c.id)}</em></button>`).join('');
  const cats = [...new Set(places.map(p => p.category))].sort((a, b) => a.localeCompare(b, 'vi'));
  $('cats').innerHTML = cats.length ? ['', ...cats].map(c => `<button class="${c === state.cat ? 'on' : ''}" data-cat="${esc(c)}" aria-pressed="${c === state.cat}">${esc(c || 'Tất cả')}</button>`).join('') : '';

  $('listTitle').textContent = state.origin ? 'Gần vị trí đã chọn' : 'Danh sách địa điểm';
  $('count').textContent = status === 'ok' ? `${list.length} địa điểm` : '';
  $('rows').innerHTML = status === 'loading' ? '<div class="empty">Đang tải danh sách...</div>'
    : status === 'error' ? '<div class="empty" role="alert"><b>Không tải được dữ liệu</b>Kiểm tra mạng rồi tải lại trang.</div>'
    : list.length ? list.map(p => `<button class="row c-${p.kind} ${p.id === state.sel ? 'on' : ''}" data-id="${esc(p.id)}"><span class="row-ic">${ic(p.kind)}</span><div><b>${esc(p.name)}</b><p>${esc(p.address || areaOf(p.area).name)}</p><small>${esc([p.category, p.trade].filter(Boolean).join(' · '))}${p.dist != null ? ' · cách ' + kmText(p.dist) : ''}</small></div></button>`).join('')
    : places.length && (state.q || state.cat) ? '<div class="empty"><b>Không có kết quả</b>Thử từ khóa khác hoặc bỏ bớt bộ lọc.</div>'
    : `<div class="empty"><b>Chưa có khách hàng ${A ? 'tại ' + A.name : 'nào'}</b>Thêm cửa hàng đầu tiên để hiện lên bản đồ.<br><a class="btn ghost" href="${$('addBtn').getAttribute('href')}">Thêm khách hàng</a></div>`;
  drawMarkers(list); drawDetail(list.find(p => p.id === state.sel)); paintArea();
  if (isMap && map) requestAnimationFrame(() => map.resize());
}
function drawDetail(p) {
  const el = $('detail'); el.hidden = !p; if (!p) { el.dataset.id = ''; return; }
  if (el.dataset.id === p.id) return; el.dataset.id = p.id; el.scrollTop = 0; el.className = 'detail c-' + p.kind;
  const site = httpUrl(p.website);
  el.innerHTML = `${p.photos[0] ? `<img class="cover" src="${esc(p.photos[0])}" alt="Ảnh ${esc(p.name)}" referrerpolicy="no-referrer">` : `<div class="cover none">${ic(p.kind)}</div>`}
  <button class="close" id="dClose" aria-label="Đóng chi tiết">${ic('x')}</button><div class="detail-in"><h2>${esc(p.name)}</h2>
  <div class="tags">${[p.category, p.trade, p.product, p.brand, areaOf(p.area).name].filter(Boolean).map(t => `<span>${esc(t)}</span>`).join('')}</div>
  <div class="addr">${ic('pin')}<span>${esc(p.address || 'Chưa có địa chỉ')}</span></div>
  <div class="acts"><a class="btn primary" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}">Chỉ đường</a><button class="btn ghost" id="dCopy">Sao chép địa chỉ</button></div>
  ${p.quote ? `<figure class="quote"><blockquote>${esc(p.quote)}</blockquote><figcaption>${esc(p.name)}</figcaption></figure>` : ''}${p.before ? `<p class="before">Trước đây dùng: <b>${esc(p.before)}</b></p>` : ''}
  ${p.description ? `<p class="desc">${esc(p.description)}</p>` : ''}${site ? `<p><a class="link" href="${esc(site)}" target="_blank" rel="noopener nofollow">${esc(new URL(site).hostname)}</a></p>` : ''}
  ${p.photos.length > 1 || p.videos.length ? `<div class="gal">${p.videos.map((v, i) => `<button class="vid" data-video="${esc(v)}" aria-label="Phát video ${i + 1}"><img src="https://drive.google.com/thumbnail?id=${esc(v)}&sz=w400" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()"></button>`).join('')}${p.photos.map((u, i) => `<button data-photo="${esc(u)}" aria-label="Xem ảnh ${i + 1}"><img src="${esc(u.replace('&sz=w1200', '&sz=w400'))}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>`).join('')}</div>` : ''}</div>`;
  const cover = el.querySelector('img.cover'); if (cover) cover.onerror = () => { const n = document.createElement('div'); n.className = 'cover none'; n.innerHTML = ic(p.kind); cover.replaceWith(n); };
  $('dClose').onclick = () => { state.sel = null; render(); };
  $('dCopy').onclick = async e => { const b = e.currentTarget; try { await navigator.clipboard.writeText(p.address || `${p.lat}, ${p.lng}`); b.textContent = 'Đã sao chép'; } catch { b.textContent = 'Không sao chép được'; } setTimeout(() => { b.textContent = 'Sao chép địa chỉ'; }, 1800); };
}

/* ---------- bản đồ ---------- */
function initMap() {
  try {
    map = new maplibregl.Map({ container: 'map', style: 'https://tiles.openfreemap.org/styles/liberty', bounds: boundsOf(state.area), fitBoundsOptions: { padding: 40 }, maxBounds: [[104, 10.3], [110.8, 16.2]], attributionControl: { compact: true }, minZoom: 6, dragRotate: false, pitchWithRotate: false });
  } catch (e) { console.error(e); $('map').innerHTML = '<div class="empty"><b>Trình duyệt không hiển thị được bản đồ</b>Bạn vẫn dùng được danh sách.</div>'; return; }
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
  const far = () => $('map').classList.toggle('far', map.getZoom() < 11.5); map.on('zoom', far); far();
  map.once('style.load', () => {
    map.addSource('areas', { type: 'geojson', data: window.SAPO_AREAS });
    map.addLayer({ id: 'area-fill', type: 'fill', source: 'areas', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0 } });
    map.addSource('mask', { type: 'geojson', data: window.SAPO_MASK, tolerance: 0.1 });
    map.addLayer({ id: 'mask', type: 'fill', source: 'mask', paint: { 'fill-color': '#eef2f1', 'fill-antialias': false } });
    map.addLayer({ id: 'area-line', type: 'line', source: 'areas', paint: { 'line-color': ['get', 'color'], 'line-width': 2 } });
    // Đưa tên địa danh lên trên lớp che, chỉ giữ tên nằm trong 4 tỉnh, ưu tiên tên tiếng Việt.
    for (const l of map.getStyle().layers.filter(l => l.type === 'symbol' && l['source-layer'] === 'place')) {
      if (/country|state/.test(l.id)) { map.setLayoutProperty(l.id, 'visibility', 'none'); continue; }
      const inside = ['any', ...AREAS.map(a => ['within', a.geometry])];
      map.setFilter(l.id, l.filter ? ['all', l.filter, inside] : inside);
      map.setLayoutProperty(l.id, 'text-field', ['coalesce', ['get', 'name:vi'], ['get', 'name']]);
      map.moveLayer(l.id);
    }
    ready = true; paintArea();
  });
}
function paintArea() {
  if (!ready) return; const on = state.area ? ['==', ['get', 'id'], state.area] : true;
  const op = ['interpolate', ['linear'], ['zoom'], 10, ['case', on, 1, 0.25], 11.5, 0]; // ẩn viền khi xem gần
  map.setPaintProperty('area-line', 'line-opacity', op);
  map.setPaintProperty('area-fill', 'fill-opacity', ['interpolate', ['linear'], ['zoom'], 8, ['case', on, 0.13, 0.02], 12, 0]);
}
function drawMarkers(list) {
  if (!map) return; const keep = new Set(list.map(p => p.id));
  for (const [id, m] of markers) if (!keep.has(id)) { m.remove(); markers.delete(id); }
  for (const p of list) {
    let m = markers.get(p.id);
    if (!m) {
      const el = document.createElement('button'); el.setAttribute('aria-label', p.name); el.title = p.name; el.innerHTML = ic(p.kind);
      el.classList.add('pin', 'c-' + p.kind);
      if (p.photos[0]) { const im = new Image(); im.referrerPolicy = 'no-referrer'; im.onload = () => { el.classList.add('has'); el.append(im); }; im.alt = ''; im.src = p.photos[0]; }
      el.onclick = e => { e.stopPropagation(); select(p.id); };
      m = new maplibregl.Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(map); markers.set(p.id, m);
    }
    m.getElement().classList.toggle('on', p.id === state.sel);
  }
}
function select(id) {
  state.sel = id; state.view = 'map'; render(); const p = state.places.find(x => x.id === id); if (!p || !map) return;
  map.resize(); const wide = innerWidth > 900;
  map.easeTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 14), offset: wide ? [-150, 40] : [0, -110], duration: matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 700 });
  if (!wide) $('mapbox').scrollIntoView({ block: 'center', behavior: 'smooth' });
}
const showAll = () => map?.fitBounds(boundsOf(state.area), { padding: 40 });
function setArea(id) {
  state.area = id; state.sel = null; const u = new URL(location); id ? u.searchParams.set('tinh', id) : u.searchParams.delete('tinh'); history.replaceState(null, '', u);
  if (state.view === 'admin') state.view = 'map';
  render(); showAll();
}

/* ---------- tìm quanh vị trí ---------- */
const parseLL = s => { for (const r of [/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, /@(-?\d+\.\d+),(-?\d+\.\d+)/, /[?&](?:q|query|ll|destination)=(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/i, /^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/]) { const m = s.match(r); if (m) return { lat: +m[1], lng: +m[2] }; } return null; };
async function locate(s) {
  const ll = parseLL(s); if (ll) return { ...ll, label: 'tọa độ đã nhập' };
  if (/^https?:\/\//i.test(s)) {
    if (!CFG.API_URL) throw Error('Link rút gọn chỉ đọc được sau khi nối Google Sheet. Hãy nhập địa chỉ hoặc tọa độ.');
    const d = await (await fetch(`${CFG.API_URL}?action=resolve&url=${encodeURIComponent(s)}`)).json();
    if (!d.ok) throw Error(d.error || 'Không đọc được link này.'); return { lat: d.lat, lng: d.lng, label: 'link Google Maps' };
  }
  const u = new URL('https://nominatim.openstreetmap.org/search'); const [[w, so], [e, n]] = boundsOf(state.area);
  u.search = new URLSearchParams({ format: 'jsonv2', limit: 1, countrycodes: 'vn', 'accept-language': 'vi', viewbox: [w, n, e, so].join(','), bounded: 1, q: s });
  const r = await fetch(u); if (!r.ok) throw Error('Dịch vụ tìm địa chỉ đang bận. Thử lại sau ít phút.');
  const [h] = await r.json(); if (!h) throw Error('Không tìm thấy địa chỉ trong địa bàn này. Thử ghi ngắn hơn, ví dụ tên đường và thành phố.');
  return { lat: +h.lat, lng: +h.lon, label: h.display_name.split(',').slice(0, 3).join(',') };
}
function setOrigin(o) {
  if (!areaAt(o.lng, o.lat)) throw Error('Vị trí này nằm ngoài 4 địa bàn.');
  if (state.area && areaAt(o.lng, o.lat) !== state.area) setArea('');
  state.origin = o; state.sel = null; originMarker?.remove();
  if (map) { const el = document.createElement('div'); el.className = 'me'; originMarker = new maplibregl.Marker({ element: el }).setLngLat([o.lng, o.lat]).addTo(map); }
  render(); const l = visible();
  $('nearMsg').innerHTML = `${l.length ? `Gần nhất: <b>${esc(l[0].name)}</b>, cách ${kmText(l[0].dist)} đường chim bay.` : 'Đã tìm thấy vị trí, chưa có khách hàng nào phù hợp.'} <button type="button" class="link" id="nearClear" style="text-decoration:underline">Bỏ vị trí</button>`;
  $('nearClear').onclick = () => { state.origin = null; originMarker?.remove(); $('nearMsg').textContent = ''; $('nearQ').value = ''; render(); };
  if (map) { const b = new maplibregl.LngLatBounds([o.lng, o.lat], [o.lng, o.lat]); l.slice(0, 3).forEach(p => b.extend([p.lng, p.lat])); map.fitBounds(b, { padding: { top: 170, bottom: 70, left: 60, right: 60 }, maxZoom: 14 }); }
}
$('nearForm').onsubmit = async e => { e.preventDefault(); const s = $('nearQ').value.trim(); if (!s) return $('nearQ').focus(); const b = e.submitter; if (b) b.disabled = true; $('nearMsg').textContent = 'Đang tìm vị trí...'; try { setOrigin(await locate(s)); } catch (x) { $('nearMsg').textContent = x instanceof TypeError ? 'Không kết nối được. Kiểm tra mạng rồi thử lại.' : x.message; } finally { if (b) b.disabled = false; } };
$('bNear').onclick = () => { if (!navigator.geolocation) return void ($('nearMsg').textContent = 'Trình duyệt không hỗ trợ định vị.'); $('nearMsg').textContent = 'Đang lấy vị trí của bạn...'; navigator.geolocation.getCurrentPosition(p => { try { setOrigin({ lat: p.coords.latitude, lng: p.coords.longitude }); } catch (x) { $('nearMsg').textContent = x.message; } }, () => { $('nearMsg').textContent = 'Không lấy được vị trí. Hãy cho phép định vị trong trình duyệt.'; }, { enableHighAccuracy: true, timeout: 12000 }); };
$('bAll').onclick = () => { state.sel = null; render(); showAll(); };
const setFull = v => { document.body.classList.toggle('full', v); $('fullText').textContent = v ? 'Thu nhỏ' : 'Phóng to'; map?.resize(); };
$('bFull').onclick = () => setFull(!document.body.classList.contains('full'));

/* ---------- sự kiện chung ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-area],[data-cat],[data-view],[data-id].row,[data-photo],[data-video]'); if (!t) return;
  if (t.dataset.photo || t.dataset.video) { const all = [...t.closest('.gal').children]; openMedia(all.map(b => ({ photo: b.dataset.photo, video: b.dataset.video })), all.indexOf(t)); }
  else if ('area' in t.dataset) setArea(t.dataset.area);
  else if ('cat' in t.dataset) { state.cat = t.dataset.cat; render(); }
  else if (t.dataset.view) { state.view = t.dataset.view; setFull(false); render(); scrollTo(0, 0); }
  else select(t.dataset.id);
});

/* ---------- xem ảnh, video lớn: vuốt ngang để chuyển ---------- */
const box = $('photoBox'); let media = [], cur = -1, aim = null, aimTimer;
const playVideo = i => {
  const f = Object.assign(document.createElement('iframe'), { allow: 'autoplay; fullscreen', allowFullscreen: true, title: 'Video cửa hàng', credentialless: true }); // không dùng phiên Google của người xem: phiên hết hạn làm trình phát báo lỗi
  f.src = `https://drive.google.com/file/d/${media[i].video}/preview`; box.children[i].querySelector('.play').replaceWith(f);
};
const poster = id => { const b = document.createElement('button'); b.className = 'play'; b.setAttribute('aria-label', 'Phát video'); const m = new Image(); m.alt = ''; m.referrerPolicy = 'no-referrer'; m.onerror = () => m.remove(); m.src = `https://drive.google.com/thumbnail?id=${id}&sz=w1200`; b.append(m); return b; };
function showSlide(i) {
  if (i === cur) return;
  const old = box.children[cur]?.querySelector('iframe'); if (old) old.replaceWith(poster(media[cur].video)); // dừng video khi chuyển
  cur = i;
  [i, i + 1, i - 1].forEach(k => { const m = box.children[k]?.querySelector('img[data-src]'); if (m) { m.src = m.dataset.src; m.removeAttribute('data-src'); } });
  $('photoNo').textContent = `${i + 1} / ${media.length}`; $('photoNo').hidden = media.length < 2;
  $('photoPrev').hidden = i === 0; $('photoNext').hidden = i === media.length - 1;
}
function openMedia(list, i) {
  media = list; cur = -1; aim = null;
  box.replaceChildren(...list.map((x, k) => {
    const d = document.createElement('div'); d.className = 'slide';
    if (x.photo) { const m = new Image(); m.alt = `Ảnh ${k + 1} / ${list.length}`; m.referrerPolicy = 'no-referrer'; m.draggable = false; m.dataset.src = x.photo; d.append(m); }
    else { const p = document.createElement('p'); p.append('Video mới tải lên cần vài phút mới xem được. ', Object.assign(document.createElement('a'), { textContent: 'Mở trên Google Drive', href: `https://drive.google.com/file/d/${x.video}/view`, target: '_blank', rel: 'noopener' })); d.append(poster(x.video), p); }
    return d;
  }));
  $('photo').showModal(); box.scrollTo({ left: i * box.clientWidth, behavior: 'instant' }); showSlide(i); if (list[i].video) playVideo(i);
}
const goMedia = n => { const i = Math.min(media.length - 1, Math.max(0, (aim ?? cur) + n)); aim = i; clearTimeout(aimTimer); aimTimer = setTimeout(() => { aim = null; }, 600); box.scrollTo({ left: i * box.clientWidth, behavior: 'smooth' }); };
box.onscroll = () => { if ($('photo').open && box.clientWidth) showSlide(Math.min(media.length - 1, Math.max(0, Math.round(box.scrollLeft / box.clientWidth)))); };
addEventListener('resize', () => { if ($('photo').open) box.scrollTo({ left: cur * box.clientWidth, behavior: 'instant' }); });
$('photoPrev').onclick = () => goMedia(-1); $('photoNext').onclick = () => goMedia(1); $('photoClose').onclick = () => $('photo').close();
box.onclick = e => { if (e.target.closest('.play')) playVideo(cur); else if (e.target.className === 'slide') $('photo').close(); };
$('photo').onkeydown = e => { const n = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (n) { e.preventDefault(); goMedia(n); } };
$('photo').onclose = () => { box.replaceChildren(); media = []; cur = -1; }; // dừng video khi đóng
/* ---------- khách cùng ngành gần quán đang gặp ---------- */
const lower1 = s => s === 'FnB' ? 'ăn uống' : s.charAt(0).toLowerCase() + s.slice(1);
let peer = null;
function openPeer() {
  const el = $('peerTrade'), old = el.value, count = {}, groups = Object.fromEntries(Object.entries(window.SAPO_TRADES).map(([c, l]) => [c, [...l]]));
  for (const p of state.places) if (p.trade) { count[p.trade] = (count[p.trade] || 0) + 1; const g = groups[p.category] ||= []; if (!g.includes(p.trade)) g.push(p.trade); }
  el.replaceChildren(new Option('Chọn ngành nghề', ''), ...Object.entries(groups).map(([c, l]) => { const g = document.createElement('optgroup'); g.label = c; g.append(...l.map(t => { const o = new Option(count[t] ? `${t} (${count[t]})` : t, t); o.dataset.cat = c; return o; })); return g; }));
  el.value = old; $('peerMsg').textContent = ''; $('peer').showModal();
}
const gpsNow = () => new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lng: p.coords.longitude }), () => no(Error('Không lấy được vị trí. Hãy cho phép định vị hoặc nhập địa chỉ quán.')), { enableHighAccuracy: true, timeout: 12000 }) : no(Error('Trình duyệt không hỗ trợ định vị. Hãy nhập địa chỉ quán.')));
function findPeers(origin, trade, cat) {
  const near = l => l.map(p => ({ ...p, dist: km(origin, p) })).sort((a, b) => a.dist - b.dist);
  const exact = near(state.places.filter(p => p.trade === trade)), list = exact.length || cat === 'Khác' ? exact : near(state.places.filter(p => p.category === cat));
  // Chỉ nói "gần" khi thật sự trong 10 km; lấy vòng nhỏ nhất đủ 3 khách.
  const within = r => list.filter(p => p.dist <= r).length, max = within(10), radius = max ? [1, 2, 3, 5, 10].find(r => within(r) >= Math.min(3, max)) : 0;
  return { origin, trade, cat, exact: !!exact.length, list, radius, n: radius ? within(radius) : 0 };
}
function peerMessage(r) {
  const job = lower1(r.exact ? r.trade : r.cat), top = r.list.slice(0, r.radius ? Math.min(3, r.n) : 3), said = r.list.slice(0, 5).find(p => p.quote);
  const u = new URL('./', location.href), ids = new Set(top.map(p => p.area)); if (ids.size === 1) u.searchParams.set('tinh', [...ids][0]); u.searchParams.set('tim', fold(r.exact ? r.trade : r.cat));
  return [`Dạ, em gửi anh/chị ${r.radius ? `các khách ngành ${job} gần mình` : `vài khách ngành ${job}`} đang dùng Sapo:`,
    ...top.map((p, i) => `${i + 1}. ${p.name}${p.address ? ` - ${p.address.replace(/,\s*Việt Nam\s*$/i, '')}` : ''} (cách khoảng ${p.dist < 1 ? Math.max(50, Math.round(p.dist * 20) * 50) + ' m' : kmText(p.dist)})`),
    ...(said ? ['', `${said.name} chia sẻ: “${said.quote}”`] : []), '', `Anh/chị xem hình ảnh tại đây: ${u}`].join('\n');
}
function drawPeers(r) {
  peer = r; $('peerOut').hidden = !r.list.length; if (!r.list.length) { $('peerMsg').textContent = `Chưa có khách ngành ${lower1(r.trade)} nào trên bản đồ.`; return; }
  const job = lower1(r.exact ? r.trade : r.cat);
  $('peerMsg').textContent = r.exact ? '' : `Chưa có khách ngành ${lower1(r.trade)}. Đây là các khách ${job} gần nhất.`;
  $('peerSum').textContent = r.radius ? `${r.n} khách ngành ${job} trong ${r.radius} km` : `Chưa có khách ngành ${job} nào trong 10 km. Gần nhất:`;
  $('peerRows').innerHTML = r.list.slice(0, 5).map(p => `<button type="button" class="row c-${p.kind}" data-peer="${esc(p.id)}">${p.photos[0] ? `<img class="row-ph" src="${esc(p.photos[0].replace('&sz=w1200', '&sz=w400'))}" alt="" referrerpolicy="no-referrer">` : `<span class="row-ic">${ic(p.kind)}</span>`}<div><b>${esc(p.name)}</b><p>${esc(p.address || areaOf(p.area).name)}</p><small>Cách ${kmText(p.dist)}</small>${p.quote ? `<q>${esc(p.quote)}</q>` : ''}</div></button>`).join('');
  $('peerText').value = peerMessage(r); $('peerShare').hidden = !navigator.share;
  $('peerSum').scrollIntoView({ block: 'start', behavior: 'smooth' });
}
$('peerBtn').onclick = openPeer; $('peerClose').onclick = () => $('peer').close();
$('peer').onclick = e => { if (e.target === $('peer')) return $('peer').close(); const b = e.target.closest('[data-peer]'); if (b) { $('peer').close(); showPeers(); select(b.dataset.peer); } };
$('peerForm').onsubmit = async e => {
  e.preventDefault(); const o = $('peerTrade').selectedOptions[0], s = $('peerQ').value.trim(), msg = $('peerMsg');
  $('peerOut').hidden = true;
  if (state.status !== 'ok') return void (msg.textContent = state.status === 'error' ? 'Không tải được dữ liệu. Hãy tải lại trang.' : 'Dữ liệu đang tải, thử lại sau vài giây.');
  $('peerGo').disabled = true; msg.textContent = s ? 'Đang tìm địa chỉ...' : 'Đang lấy vị trí của bạn...';
  try { const at = s ? await locate(s) : await gpsNow(); if (!areaAt(at.lng, at.lat)) throw Error('Vị trí này nằm ngoài 4 địa bàn.'); msg.textContent = ''; drawPeers(findPeers(at, o.value, o.dataset.cat)); }
  catch (x) { msg.textContent = x instanceof TypeError ? 'Không kết nối được. Kiểm tra mạng rồi thử lại.' : x.message; }
  finally { $('peerGo').disabled = false; }
};
// Đưa kết quả ra bản đồ: lọc đúng ngành và đặt vị trí quán đang gặp.
function showPeers() { setArea(''); state.view = 'map'; state.cat = peer.exact ? '' : peer.cat; state.q = $('q').value = peer.exact ? peer.trade : ''; setOrigin(peer.origin); }
$('peerMap').onclick = () => { $('peer').close(); showPeers(); $('mapbox').scrollIntoView({ block: 'center', behavior: 'smooth' }); };
$('peerCopy').onclick = async e => { const b = e.currentTarget; try { await navigator.clipboard.writeText($('peerText').value); b.textContent = 'Đã sao chép'; } catch { $('peerText').select(); b.textContent = 'Giữ vào tin nhắn để chép'; } setTimeout(() => { b.textContent = 'Sao chép tin nhắn'; }, 1800); };
$('peerShare').onclick = () => navigator.share({ text: $('peerText').value }).catch(() => {});
$('q').value = state.q;
$('q').oninput = e => { state.q = e.target.value; render(); };
addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (state.view === 'admin') { state.view = 'map'; render(); } $('q').focus(); }
  if (e.key === 'Escape' && !$('photo').open && !$('peer').open) { if (state.sel) { state.sel = null; render(); } else setFull(false); }
});
document.querySelectorAll('[data-ic]').forEach(e => { e.innerHTML = ic(e.dataset.ic); });
document.querySelectorAll('[data-team]').forEach(e => { e.textContent = CFG.TEAM; });
document.querySelectorAll('[data-team-short]').forEach(e => { e.textContent = CFG.TEAM_SHORT; });
document.querySelectorAll('[data-year]').forEach(e => { e.textContent = new Date().getFullYear(); });
$('demoBar').hidden = !DEMO;
initMap(); render(); load();
