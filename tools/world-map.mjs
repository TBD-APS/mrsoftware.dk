// Geometry and markup for the homepage shipment map. Everything here runs at
// build time: the page ships a finished SVG, so the browser needs no map
// library, no tiles and no API key, and the map still reads without JavaScript.
const RAD = Math.PI / 180;
export const VIEW_WIDTH = 1000;

// Natural Earth I projection (Šavrič, Patterson and Jenny, 2015). y grows south
// so the result can be used as SVG coordinates directly.
export function project([lng, lat]) {
  const lambda = lng * RAD;
  const phi = lat * RAD;
  const phi2 = phi * phi;
  const phi4 = phi2 * phi2;
  return [
    lambda * (0.8707 - 0.131979 * phi2 + phi4 * (-0.013791 + phi4 * (0.003971 * phi2 - 0.001529 * phi4))),
    -phi * (1.007226 + phi2 * (0.015085 + phi4 * (-0.044475 + 0.028874 * phi2 - 0.005916 * phi4))),
  ];
}

// The frame turns a longitude/latitude window into a 1000-unit-wide SVG view.
export function frame({ west, east, south, north }) {
  const edge = [];
  for (let step = 0; step <= 32; step += 1) {
    const lng = west + (east - west) * step / 32;
    const lat = south + (north - south) * step / 32;
    edge.push([lng, south], [lng, north], [west, lat], [east, lat]);
  }
  const points = edge.map(project);
  const minX = Math.min(...points.map(point => point[0]));
  const maxX = Math.max(...points.map(point => point[0]));
  const minY = Math.min(...points.map(point => point[1]));
  const maxY = Math.max(...points.map(point => point[1]));
  const scale = VIEW_WIDTH / (maxX - minX);
  const height = Math.round((maxY - minY) * scale);
  const toView = coordinates => {
    const [x, y] = project(coordinates);
    return [(x - minX) * scale, (y - minY) * scale];
  };
  return { width: VIEW_WIDTH, height, toView };
}

// TopoJSON stores shared, delta-encoded arcs. This returns every land ring as
// longitude/latitude points.
export function landRings(topology, objectName = 'land') {
  const { scale: [sx, sy], translate: [tx, ty] } = topology.transform;
  const arcs = topology.arcs.map(arc => {
    let x = 0;
    let y = 0;
    return arc.map(([dx, dy]) => [(x += dx) * sx + tx, (y += dy) * sy + ty]);
  });
  const arcPoints = index => (index < 0 ? arcs[~index].slice().reverse() : arcs[index]);
  const ring = indexes => indexes.flatMap((index, position) => {
    const points = arcPoints(index);
    return position ? points.slice(1) : points;
  });
  const rings = [];
  const visit = geometry => {
    if (geometry.type === 'GeometryCollection') geometry.geometries.forEach(visit);
    else if (geometry.type === 'Polygon') rings.push(...geometry.arcs.map(ring));
    else if (geometry.type === 'MultiPolygon') for (const polygon of geometry.arcs) rings.push(...polygon.map(ring));
  };
  visit(topology.objects[objectName]);
  return rings;
}

// Land as polygons ([outer ring, ...holes]) in longitude/latitude, each ring
// unwrapped across the antimeridian. The deck.gl film draws these.
export function landPolygons(topology, objectName = 'land') {
  const { scale: [sx, sy], translate: [tx, ty] } = topology.transform;
  const arcs = topology.arcs.map(arc => {
    let x = 0;
    let y = 0;
    return arc.map(([dx, dy]) => [(x += dx) * sx + tx, (y += dy) * sy + ty]);
  });
  const arcPoints = index => (index < 0 ? arcs[~index].slice().reverse() : arcs[index]);
  const ring = indexes => unwrap(indexes.flatMap((index, position) => {
    const points = arcPoints(index);
    return position ? points.slice(1) : points;
  }));
  const polygons = [];
  const visit = geometry => {
    if (geometry.type === 'GeometryCollection') geometry.geometries.forEach(visit);
    else if (geometry.type === 'Polygon') polygons.push(geometry.arcs.map(ring));
    else if (geometry.type === 'MultiPolygon') for (const polygon of geometry.arcs) polygons.push(polygon.map(ring));
  };
  visit(topology.objects[objectName]);
  return polygons;
}

const round = value => Number(value.toFixed(1));
const pair = ([x, y]) => `${round(x)} ${round(y)}`;

// Rings that cross the antimeridian (Chukotka, Fiji) jump from +180 to -180.
// Unwrapping keeps each ring continuous, then moves it back so its median
// longitude lies within ±180, instead of drawing a line across the map.
export function unwrap(ring) {
  let offset = 0;
  let previous = null;
  const points = ring.map(([lng, lat]) => {
    if (previous !== null) {
      const step = lng + offset - previous;
      if (step > 180) offset -= 360;
      else if (step < -180) offset += 360;
    }
    previous = lng + offset;
    return [previous, lat];
  });
  const longitudes = points.map(point => point[0]).sort((a, b) => a - b);
  const median = longitudes[Math.floor(longitudes.length / 2)];
  const shift = median > 180 ? -360 : median < -180 ? 360 : 0;
  return shift ? points.map(([lng, lat]) => [lng + shift, lat]) : points;
}

// Land as one path: rings that fall wholly outside the view, or are smaller
// than a few units, are dropped, and points closer than `minStep` are thinned.
export function landPath(rings, { width, height, toView }, { margin = 40, minStep = 0.8, minArea = 3 } = {}) {
  const parts = [];
  for (const ring of rings) {
    const points = [];
    for (const coordinates of unwrap(ring)) {
      const point = toView(coordinates);
      const last = points[points.length - 1];
      if (!last || Math.hypot(point[0] - last[0], point[1] - last[1]) >= minStep) points.push(point);
    }
    if (points.length < 3) continue;
    const xs = points.map(point => point[0]);
    const ys = points.map(point => point[1]);
    if (Math.max(...xs) < -margin || Math.min(...xs) > width + margin || Math.max(...ys) < -margin || Math.min(...ys) > height + margin) continue;
    let area = 0;
    for (let index = 0; index < points.length; index += 1) {
      const [x1, y1] = points[index];
      const [x2, y2] = points[(index + 1) % points.length];
      area += x1 * y2 - x2 * y1;
    }
    if (Math.abs(area / 2) < minArea) continue;
    parts.push(`M${points.map(pair).join(' ')}Z`);
  }
  return parts.join('');
}

// A faint graticule every `step` degrees, as in the Light Scandinavian brief.
export function graticulePath({ toView }, { west, east, south, north }, step = 20) {
  const parts = [];
  const first = value => Math.ceil(value / step) * step;
  for (let lng = first(west); lng <= east; lng += step) {
    const points = [];
    for (let lat = south - 10; lat <= north + 10; lat += 2) points.push(toView([lng, lat]));
    parts.push(`M${points.map(pair).join(' ')}`);
  }
  for (let lat = first(south); lat <= north; lat += step) {
    const points = [];
    for (let lng = west - 20; lng <= east + 20; lng += 2) points.push(toView([lng, lat]));
    parts.push(`M${points.map(pair).join(' ')}`);
  }
  return parts.join('');
}

// A route drawn as a raised arc between its two ports, bending towards the top
// of the map so routes read like the brief's ArcLayer without a 3D renderer.
// The bend is capped so no arc leaves the top of the view.
export function routePath(source, target, { toView }, lift = 0.22) {
  const [x1, y1] = toView(source);
  const [x2, y2] = toView(target);
  const length = Math.hypot(x2 - x1, y2 - y1);
  let [nx, ny] = [-(y2 - y1) / length, (x2 - x1) / length];
  if (ny > 0) [nx, ny] = [-nx, -ny];
  const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
  let height = Math.min(length * lift, 90);
  if (ny < 0) height = Math.min(height, Math.max(0, (my - 16) / -ny));
  // A quadratic curve peaks halfway to its control point.
  return `M${pair([x1, y1])}Q${pair([mx + nx * height * 2, my + ny * height * 2])} ${pair([x2, y2])}`;
}

export const STATUS_WORDS = { optimal: 'On schedule', warning: 'Delayed', critical: 'Needs attention' };

export const nodeRadius = shipments => round(Math.min(8, Math.max(3.5, Math.sqrt(shipments) / 4)));
export const routeWidth = volume => (0.8 + Math.sqrt(volume) / 10).toFixed(2);

const escape = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function labelPosition(direction, radius) {
  if (direction === 's') return `x="0" y="${round(radius + 12)}" text-anchor="middle"`;
  if (direction === 'e') return `x="${round(radius + 5)}" y="4" text-anchor="start"`;
  if (direction === 'w') return `x="${round(-radius - 5)}" y="4" text-anchor="end"`;
  return `x="0" y="${round(-radius - 6)}" text-anchor="middle"`;
}

const formatTrend = trend => `${trend > 0 ? '+' : ''}${trend}%`;

// The section markup that tools/build-world-map.mjs writes into index.html.
export function sectionMarkup(data, view, landSource) {
  const nodes = new Map(data.nodes.map(node => [node.id, node]));
  for (const route of data.routes) {
    if (!nodes.has(route.source) || !nodes.has(route.target)) throw Error(`Unknown city in route ${route.source} to ${route.target}`);
  }
  const routes = data.routes.map((route, index) => {
    const d = routePath(nodes.get(route.source).coordinates, nodes.get(route.target).coordinates, view);
    const duration = (3.2 + (index % 4) * 0.7).toFixed(1);
    const delay = (-(index * 0.9) % 4).toFixed(1);
    return `<path class="world-map-route" d="${d}" stroke-width="${routeWidth(route.volume)}"/>`
      + `<path class="world-map-pulse" d="${d}" pathLength="1" style="--pulse-duration: ${duration}s; --pulse-delay: ${delay}s"/>`;
  }).join('\n            ');
  const marks = data.nodes.map((node, index) => {
    const [x, y] = view.toView(node.coordinates);
    const radius = nodeRadius(node.shipments);
    return `<a class="world-map-node" href="#map-${node.id}" data-node="${node.id}" data-status="${node.status}" aria-label="${escape(node.name)}" transform="translate(${round(x)} ${round(y)})">`
      + `<g class="world-map-mark" style="--ring-delay: ${(-(index * 0.37) % 2.4).toFixed(2)}s">`
      + `<circle class="world-map-hit" r="${round(radius + 7)}"/>`
      + `<circle class="world-map-ring" r="${radius}"/>`
      + `<circle class="world-map-dot" r="${radius}"/>`
      + `<text class="world-map-label" ${labelPosition(node.label, radius)}>${escape(node.name)}</text>`
      + '</g></a>';
  }).join('\n            ');
  const ports = data.nodes.map(node => `<li><a href="#map-${node.id}" data-node="${node.id}"><span class="world-map-dot-key" data-status="${node.status}" aria-hidden="true"></span><span class="world-map-port-name">${escape(node.name)}</span> <span class="world-map-status-word">${STATUS_WORDS[node.status]}</span></a></li>`).join('\n              ');
  const cards = data.nodes.map(node => {
    const links = data.routes
      .filter(route => route.source === node.id || route.target === node.id)
      .map(route => {
        const other = nodes.get(route.source === node.id ? route.target : route.source);
        return `<li><a href="#map-${other.id}" data-node="${other.id}">${escape(other.name)}</a> <span class="world-map-volume"><span data-number="${route.volume}">${route.volume}</span> a week</span></li>`;
      }).join('');
    return `<article class="world-map-card" id="map-${node.id}" data-node="${node.id}" tabindex="-1" aria-labelledby="map-${node.id}-name">
                <div class="world-map-card-head">
                  <div><h3 id="map-${node.id}-name">${escape(node.name)}</h3><p class="world-map-country">${escape(node.country)}</p></div>
                  <a class="world-map-close" href="#world-map" data-mr-button="plain" aria-label="Close">×</a>
                </div>
                <p class="world-map-status" data-status="${node.status}">${STATUS_WORDS[node.status]}</p>
                <dl class="world-map-facts">
                  <div><dt>Shipments this week</dt><dd data-number="${node.shipments}">${node.shipments}</dd></div>
                  <div><dt>On time</dt><dd data-percent="${node.onTime}">${node.onTime}%</dd></div>
                  <div><dt>Change from last week</dt><dd data-trend="${node.trend}">${formatTrend(node.trend)}</dd></div>
                </dl>
                <p class="world-map-event"><span class="world-map-event-label">Latest event</span> <span class="world-map-event-text">${escape(node.lastEvent)}</span></p>
                <h4>Routes</h4>
                <ul class="world-map-links">${links}</ul>
              </article>`;
  }).join('\n              ');
  return `<section class="section world-map-section" id="world-map" aria-labelledby="world-map-heading" data-world-map>
      <link rel="stylesheet" href="/css/world-map.css" fetchpriority="low">
      <div class="page-width">
        <div class="world-map-head" data-reveal>
          <div class="copy">
            <p class="eyebrow">Shipment map</p>
            <h2 class="heading" id="world-map-heading">Every shipment, on one map.</h2>
            <p class="lead">Point at a port to see its week. Pick a port to read the latest event and where its routes go.</p>
            <p data-link-list-from="home-world-map" data-link-list-heading=""><a href="/demo/mobility/">Traffic atlas</a></p>
          </div>
          <p class="world-map-badge">Example data, not customer figures</p>
        </div>
        <div class="world-map-body">
        <figure class="world-map-figure">
          <div class="world-map-canvas" style="aspect-ratio: ${view.width} / ${view.height}">
            <img class="world-map-land" src="${landSource}" width="${view.width}" height="${view.height}" alt="" loading="lazy" decoding="async">
            <svg class="world-map-svg" viewBox="0 0 ${view.width} ${view.height}" role="group" aria-label="Ports and shipping routes">
              <g class="world-map-routes" aria-hidden="true">
            ${routes}
              </g>
              <g class="world-map-nodes">
            ${marks}
              </g>
            </svg>
            <div class="world-map-tooltip" role="tooltip" id="world-map-tooltip" hidden></div>
          </div>
          <figcaption class="world-map-legend">
            <ul>
              <li><span class="world-map-dot-key" data-status="optimal" aria-hidden="true"></span>On schedule</li>
              <li><span class="world-map-dot-key" data-status="warning" aria-hidden="true"></span>Delayed</li>
              <li><span class="world-map-dot-key" data-status="critical" aria-hidden="true"></span>Needs attention</li>
              <li><span class="world-map-line-key" aria-hidden="true"></span>Thicker line, more shipments</li>
            </ul>
            <button class="world-map-motion" data-mr-button="plain" type="button" data-label-pause="Pause motion" data-label-play="Play motion" hidden>Pause motion</button>
          </figcaption>
        </figure>
        <div class="world-map-details">
          <div class="world-map-cards">
            <p class="world-map-hint">Pick a port on the map or in the list to see its latest event and routes.</p>
              ${cards}
          </div>
          <nav class="world-map-ports" aria-labelledby="world-map-ports-heading">
            <h3 id="world-map-ports-heading">Ports</h3>
            <ul>
              ${ports}
            </ul>
          </nav>
        </div>
        </div>
      </div>
    </section>`;
}
