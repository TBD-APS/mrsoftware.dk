(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const isDanish = document.documentElement.lang === 'da';
  const t = (en, da) => isDanish ? da : en;
  const locale = isDanish ? 'da-DK' : 'en-GB';
  const clock = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const number = new Intl.NumberFormat(locale);
  const coordinate = new Intl.NumberFormat(locale, { maximumFractionDigits: 5 });
  const layerDefs = {
    road: [t('Road reports · Denmark', 'Vejmeldinger · Danmark'), '#ae4a20', 'Vejdirektoratet'],
    air: [t('Flights · Denmark area', 'Fly · Omkring Danmark'), '#1367a2', 'adsb.lol'],
    rail: [t('Trains · Finland', 'Tog · Finland'), '#564395', 'Fintraffic / Digitraffic'],
    ship: [t('Ships · Finland', 'Skibe · Finland'), '#006d78', 'Fintraffic / Digitraffic'],
    count: [t('Traffic counts · Copenhagen', 'Trafiktællinger · København'), '#146851', 'Københavns Kommune'],
  };
  const state = {};
  const mapGroups = {};
  let roadType = 'all';
  const L = window.L;
  let map, tiles, placeLabels, focusMarker;
  const lookupInterval = 5 * 60_000;
  let refreshing = false, lookupVersion = 0, selected = null;
  const geometryCredit = '<a href="https://www.naturalearthdata.com/">Natural Earth</a> · Boney';
  const streetCredit = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
  const terrainCredit = streetCredit + ' · SRTM · <a href="https://opentopomap.org/">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA</a>)';
  const areas = {
    dk: [[54.53, 8.07], [57.79, 13.00]],
    cph: [[55.615, 12.46], [55.73, 12.64]],
    fi: [[59.3, 19.0], [67.5, 30.1]],
    gulf: [[59.45, 22.7], [60.63, 27.7]],
  };
  function node(tag, value, cls) {
    const element = document.createElement(tag);
    if (value !== undefined) element.textContent = value;
    if (cls) element.className = cls;
    return element;
  }
  function age(value) {
    const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60000));
    if (minutes < 1) return t('just now', 'lige nu');
    if (minutes < 60) return minutes + t(' min ago', ' min siden');
    if (minutes < 1440) return Math.floor(minutes / 60) + t(' h ago', ' t siden');
    return date.format(new Date(value));
  }
  function dateText(item) {
    const time = Date.parse(item.observedAt);
    if (!Number.isFinite(time)) return t('Source time unavailable', 'Kildetidspunkt mangler');
    if (item.kind === 'count') return t('Count date', 'Tælledato') + ' · ' + date.format(time);
    const label = item.kind === 'road' ? t('Report updated', 'Melding opdateret') : t('Position observed', 'Position observeret');
    return label + ' · ' + clock.format(time) + ' (' + age(item.observedAt) + ')';
  }
  function description(item) {
    const box = node('div', undefined, 'map-popup');
    const label = !isDanish && item.kind === 'rail' ? item.label.replace(/^Tog /, 'Train ') : item.label;
    box.append(node('strong', label));
    if (item.kind === 'ship') box.append(node('code', 'MMSI ' + item.id));
    else if (label !== item.id) box.append(node('code', item.id));
    if (item.detail) box.append(node('span', item.detail));
    box.append(node('small', t('Latitude', 'Breddegrad') + ' ' + coordinate.format(item.lat) + ' · ' + t('Longitude', 'Længdegrad') + ' ' + coordinate.format(item.lon)));
    box.append(node('small', dateText(item)), node('small', t('Source', 'Kilde') + ' · ' + layerDefs[item.kind][2]));
    if (item.kind === 'ship' && Date.now() - Date.parse(item.observedAt) > 15 * 60_000) {
      const notice = node('span', t('Last known position · over 15 minutes old', 'Sidst kendte position · over 15 minutter gammel'), 'position-age-notice');
      notice.dataset.stale = 'true';
      box.append(notice);
    }
    return box;
  }
  function showRegion(code) {
    if (!map || !areas[code]) return;
    map.fitBounds(areas[code], { padding: [10, 10], animate: false });
    $('area').value = code;
  }
  function baseStyle(code) {
    if (!map) return;
    if (tiles) map.removeLayer(tiles);
    tiles = null;
    $('map-notice').textContent = '';
    if (code === 'geo') {
      placeLabels.addTo(map);
      return;
    }
    placeLabels.remove();
    const terrain = code === 'terrain';
    const layer = L.tileLayer(terrain ? 'https://a.tile.opentopomap.org/{z}/{x}/{y}.png' : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: terrain ? terrainCredit : streetCredit, maxNativeZoom: terrain ? 13 : 19, maxZoom: 19, noWrap: true,
    });
    tiles = layer;
    let successes = 0, errors = 0;
    layer.on('loading', () => { successes = 0; errors = 0; });
    layer.on('tileload', () => successes++);
    layer.on('tileerror', () => errors++);
    layer.on('load', () => {
      if (layer !== tiles || !errors) return;
      // Leaflet still uses its map reference after firing the load event.
      queueMicrotask(() => {
        if (layer !== tiles) return;
        if (!successes) {
          $('map-style').value = 'geo';
          baseStyle('geo');
        }
        $('map-notice').textContent = t('Some map tiles are missing. The geography layer is visible underneath.', 'Nogle kortfelter mangler. Geografikortet vises nedenunder.');
      });
    });
    layer.addTo(map);
  }
  function initMap() {
    if (!L) {
      $('map-notice').textContent = t('Map unavailable. The ID lookup is still available.', 'Kortet er utilgængeligt. Du kan stadig søge efter et ID.');
      return;
    }
    map = L.map('map', { preferCanvas: true, minZoom: 2, maxZoom: 19, scrollWheelZoom: false });
    map.attributionControl.setPrefix(false);
    L.control.scale({ imperial: false }).addTo(map);
    const landPane = map.createPane('baseLand');
    landPane.style.zIndex = '190';
    landPane.style.pointerEvents = 'none';
    const placePane = map.createPane('geoNames');
    placePane.style.zIndex = '350';
    placePane.style.pointerEvents = 'none';
    placeLabels = L.layerGroup();
    const cities = [
      ['Aarhus', 56.15, 10.21], [t('Copenhagen', 'København'), 55.68, 12.57],
      ['Aalborg', 57.05, 9.92], ['Odense', 55.4, 10.39], ['Helsinki', 60.17, 24.94],
      ['Tampere', 61.5, 23.76], ['Oulu', 65.01, 25.47], ['Rovaniemi', 66.5, 25.73],
    ];
    for (const [name, lat, lon] of cities) {
      L.marker([lat, lon], { pane: 'geoNames', icon: L.divIcon({ className: 'geo-label', html: name, iconSize: [0, 0] }), interactive: false, keyboard: false }).addTo(placeLabels);
    }
    fetch('/assets/map-libs/boney-land.json').then(response => {
      if (!response.ok) throw new Error();
      return response.json();
    }).then(rings => {
      L.polygon(rings.map(ring => [ring]), { pane: 'baseLand', interactive: false, color: '#91aaa2', weight: 1, fillColor: '#f0f0df', fillOpacity: 1, attribution: geometryCredit }).addTo(map);
    }).catch(() => {
      $('map-notice').textContent = t('Geography layer unavailable.', 'Geografikortet er utilgængeligt.');
    });
    for (const kind of Object.keys(layerDefs)) mapGroups[kind] = L.layerGroup();
    map.on('moveend', () => {
      const { lat, lng } = map.getCenter().wrap();
      $('map-coordinates').textContent = Math.abs(lat).toFixed(2) + '°' + (lat >= 0 ? 'N' : 'S') + '  ' + Math.abs(lng).toFixed(2) + '°' + (lng >= 0 ? 'E' : 'W');
      $('area').value = 'custom';
    });
    const area = new URLSearchParams(location.search).get('area');
    showRegion(Object.hasOwn(areas, area) ? area : 'dk');
    baseStyle($('map-style').value);
  }
  function setVisible(kind, visible) {
    state[kind].visible = visible;
    state[kind].input.checked = visible;
    if (map) {
      if (visible) mapGroups[kind].addTo(map);
      else mapGroups[kind].remove();
    }
    if (!visible && selected?.item.kind === kind) clearSelection();
  }
  function initLayers() {
    for (const [kind, [label, color]] of Object.entries(layerDefs)) {
      const row = node('label', undefined, 'layer-row');
      row.style.setProperty('--layer-color', color);
      const words = node('span');
      const info = node('span', t('Loading…', 'Henter…'), 'layer-info');
      info.dataset.sourceStatus = kind;
      const input = node('input');
      input.type = 'checkbox';
      input.dataset.kind = kind;
      input.setAttribute('aria-label', label);
      input.addEventListener('change', () => setVisible(kind, input.checked));
      words.append(node('strong', label), info);
      row.append(node('span', undefined, 'layer-dot'), words, input);
      $('layers').append(row);
      if (kind === 'road') {
        const filter = node('label', undefined, 'road-filter');
        filter.append(node('span', t('Report type', 'Meldingstype')));
        const select = node('select');
        select.id = 'road-type';
        for (const [value, name] of [
          ['all', t('All reports', 'Alle meldinger')], ['closure', t('Closures', 'Vejspærringer')],
          ['works', t('Roadworks', 'Vejarbejde')], ['queue', t('Queues', 'Kø')],
          ['other', t('Other reports', 'Øvrige meldinger')],
        ]) {
          const option = node('option', name);
          option.value = value;
          select.append(option);
        }
        select.addEventListener('change', () => {
          roadType = select.value;
          setVisible('road', true);
          if (selected?.item.kind === 'road' && !matchesRoadType(selected.item)) clearSelection();
          renderMarkers('road');
          renderSources();
        });
        filter.append(select);
        $('layers').append(filter);
      }
      state[kind] = { items: new Map(), info, input, visible: false, checkedAt: null, status: 'loading' };
      setVisible(kind, kind !== 'count');
    }
  }
  function clearSelection() {
    selected = null;
    lookupVersion++;
    focusMarker?.remove();
    focusMarker = null;
    map?.closePopup();
    $('lookup-result').replaceChildren();
  }
  function selectRecord(item, center, lookupAt = null) {
    if (item.kind === 'road' && !matchesRoadType(item)) {
      roadType = 'all';
      $('road-type').value = 'all';
      renderMarkers('road');
      renderSources();
    }
    selected = { item, lookupAt };
    setVisible(item.kind, true);
    if (center) $('tracking-id').value = item.id;
    $('lookup-result').replaceChildren(description(item));
    if (!map) return;
    const popupWasOpen = focusMarker?.isPopupOpen();
    focusMarker?.remove();
    const at = [item.lat, item.lon];
    focusMarker = L.circleMarker(at, { radius: 9, color: '#172b28', weight: 3, fillColor: layerDefs[item.kind][1], fillOpacity: .88 }).addTo(map);
    focusMarker.bindPopup(description(item), { autoPan: center, maxWidth: 300 });
    if (center) {
      map.setView(at, item.kind === 'road' || item.kind === 'count' ? 13 : 9, { animate: false });
    }
    if (center || popupWasOpen) focusMarker.openPopup();
  }
  function matchesRoadType(item) {
    return item.kind !== 'road' || roadType === 'all' || (item.roadType || 'other') === roadType;
  }
  function renderMarkers(kind) {
    if (!map) return;
    const group = mapGroups[kind].clearLayers();
    for (const item of state[kind].items.values()) {
      if (!matchesRoadType(item)) continue;
      const marker = L.circleMarker([item.lat, item.lon], { radius: kind === 'count' ? 4 : 5, color: '#fff', weight: 1.3, fillColor: layerDefs[kind][1], fillOpacity: .92 });
      marker.on('click', () => { lookupVersion++; selectRecord(item, true); });
      group.addLayer(marker);
    }
  }
  function renderSources() {
    const chips = [];
    for (const [kind, source] of Object.entries(state)) {
      const filtered = kind === 'road' && roadType !== 'all';
      const available = filtered ? Array.from(source.items.values()).filter(matchesRoadType) : null;
      source.info.dataset.failed = String(source.status === 'failed');
      if (source.status === 'failed') {
        source.info.textContent = t('Source unavailable', 'Kilden er utilgængelig');
      } else if (source.checkedAt) {
        const count = filtered ? number.format(available.length) + ' / ' + number.format(source.items.size) : number.format(source.items.size);
        source.info.textContent = count + t(' records · checked ', ' poster · tjekket ') + age(source.checkedAt);
        source.info.title = clock.format(new Date(source.checkedAt));
      }
      const item = filtered ? available[0] : source.items.values().next().value;
      if (!item) continue;
      const chip = node('button', item.id, 'id-chip');
      chip.type = 'button';
      chip.dataset.mrButton = 'plain';
      chip.dataset.kind = kind;
      chip.title = layerDefs[kind][0] + ' · ' + item.label;
      chip.addEventListener('click', () => { lookupVersion++; selectRecord(item, true); });
      chips.push(chip);
    }
    $('sample-ids').replaceChildren(...chips);
    $('sample-heading').hidden = !chips.length;
  }
  async function json(path) {
    const response = await fetch('/api/mobility/' + path, { signal: AbortSignal.timeout(25_000) });
    if (!response.ok) {
      const error = new Error();
      error.status = response.status;
      throw error;
    }
    return response.json();
  }
  function valid(item, kind) {
    return item?.kind === kind && typeof item.id === 'string' && typeof item.label === 'string' &&
      Number.isFinite(item.lat) && Math.abs(item.lat) <= 90 && Number.isFinite(item.lon) && Math.abs(item.lon) <= 180;
  }
  async function loadSource(kind) {
    const source = state[kind];
    try {
      const data = await json(kind);
      if (!Array.isArray(data.items) || !Number.isFinite(Date.parse(data.checkedAt))) throw new Error();
      if (source.status !== 'ok' || source.checkedAt !== data.checkedAt) {
        source.items = new Map(data.items.filter(item => valid(item, kind)).map(item => [item.id.toUpperCase(), item]));
        renderMarkers(kind);
      }
      source.status = 'ok';
      source.checkedAt = data.checkedAt;
    } catch {
      source.status = 'failed';
      source.checkedAt = null;
      source.items.clear();
      renderMarkers(kind);
    }
    renderSources();
  }
  function missing(source) {
    return source?.status === 'failed' ? t('Source unavailable. Try refreshing the data.', 'Kilden er utilgængelig. Prøv at opdatere data.') :
      t('No current observation for this ID.', 'Ingen aktuel observation for dette ID.');
  }
  async function findPosition(kind, id, center) {
    const version = ++lookupVersion;
    const lookupAt = Date.now();
    const ship = kind === 'ship';
    try {
      const data = await json((ship ? 'ship/' : 'flight/') + encodeURIComponent(id));
      if (version !== lookupVersion) return;
      if (data.item === null) {
        clearSelection();
        $('lookup-result').textContent = missing();
        return;
      }
      if (!valid(data.item, kind) || data.item.id !== id) throw new Error();
      selectRecord(data.item, center, lookupAt);
    } catch (error) {
      if (version !== lookupVersion) return;
      const unavailable = ship ? t('Ship source unavailable. Try again later.', 'Skibskilden er utilgængelig. Prøv igen senere.') :
        t('Flight source unavailable. Try again later.', 'Flykilden er utilgængelig. Prøv igen senere.');
      const busy = ship ? t('Ship lookup is busy. Try again later.', 'Skibsopslag er optaget. Prøv igen senere.') :
        t('Flight lookup is busy. Try again later.', 'Flyopslag er optaget. Prøv igen senere.');
      const message = error.status === 429 ? busy : unavailable;
      if (selected?.item.kind === kind && selected.item.id === id) {
        selectRecord(selected.item, false, lookupAt);
        $('lookup-result').append(node('p', message));
      } else {
        clearSelection();
        $('lookup-result').textContent = message;
      }
    }
  }
  async function refresh() {
    if (refreshing) return;
    refreshing = true;
    $('refresh').disabled = true;
    const version = lookupVersion;
    try {
      await Promise.all(Object.keys(state).map(loadSource));
      if (!selected || version !== lookupVersion) return;
      const { item, lookupAt } = selected;
      const latest = state[item.kind].items.get(item.id.toUpperCase());
      if (latest && !(item.kind === 'ship' && Date.parse(latest.observedAt) < Date.parse(item.observedAt))) {
        // A flight found by callsign can enter and leave the regional feed.
        selectRecord(latest, false, lookupAt);
      } else if (item.kind === 'ship' || lookupAt !== null) {
        // Limit automatic provider calls for this selection. Manual searches still run immediately.
        if (lookupAt === null || Date.now() - lookupAt >= lookupInterval) {
          await findPosition(item.kind, item.id, false);
        } else {
          // Update the age without dismissing a lookup failure before the next retry.
          $('lookup-result').querySelector('.map-popup')?.replaceWith(description(item));
          focusMarker?.setPopupContent(description(item));
        }
      } else {
        clearSelection();
        $('lookup-result').textContent = missing(state[item.kind]);
      }
    } finally { refreshing = false; $('refresh').disabled = false; }
  }
  $('lookup-form').addEventListener('submit', event => {
    event.preventDefault();
    const raw = $('tracking-id').value.trim().toUpperCase();
    const mmsi = /^(?:MMSI(?:\s*:\s*|\s+))?(\d{9})$/.exec(raw)?.[1];
    const query = mmsi || raw;
    clearSelection();
    for (const source of Object.values(state)) {
      const item = source.items.get(query);
      if (item) { selectRecord(item, true); return; }
    }
    if (mmsi) {
      $('lookup-result').textContent = t('Looking up MMSI…', 'Søger efter MMSI…');
      findPosition('ship', mmsi, true);
      return;
    }
    // Send only supported identifier formats to the relevant provider.
    if (/^(AFR|BAW|DLH|EIN|FIN|KLC|KLM|NAX|NSZ|RYR|SAS|SVS|SZS)(?=[A-Z0-9]*\d)[A-Z0-9]{1,4}$/.test(query)) {
      $('lookup-result').textContent = t('Looking up callsign…', 'Søger efter kaldesignal…');
      findPosition('air', query, true);
      return;
    }
    const kind = query.startsWith('VD-') ? 'road' : query.startsWith('KK-') ? 'count' : query.startsWith('FI:') ? 'rail' : null;
    $('lookup-result').textContent = kind ? missing(state[kind]) :
      t('Unknown ID. Try a current source ID, an airline callsign or a nine-digit MMSI. Parcel numbers belong with the carrier.', 'Ukendt ID. Prøv et aktuelt kilde-ID, et kaldesignal eller et ni-cifret MMSI. Pakkenumre slås op hos transportøren.');
  });
  $('area').addEventListener('change', event => {
    const code = event.target.value;
    if (code === 'fi') { setVisible('rail', true); setVisible('ship', true); }
    if (code === 'gulf') setVisible('ship', true);
    if (code === 'cph') setVisible('count', true);
    map?.closePopup();
    showRegion(code);
  });
  $('map-style').addEventListener('change', event => baseStyle(event.target.value));
  $('refresh').addEventListener('click', refresh);
  initMap();
  initLayers();
  refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, 60000);
})();
