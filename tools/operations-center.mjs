// Markup for the operations command center model on /demo/operations/. The
// geometry comes from ./world-map.mjs, the same build-time map the homepage
// uses: the page ships a finished SVG, so the model needs no map library, no
// tiles and no API key in the browser, and it reads without JavaScript.
import { frame, graticulePath, landPath, landRings, nodeRadius, routePath, routeWidth } from './world-map.mjs';

// The command center speaks in operator words: a gateway is on schedule, on
// the watch list, or needs someone to act now.
export const STATUS_WORDS = { optimal: 'On schedule', warning: 'Watch', critical: 'Act now' };

const escape = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const round = value => Number(value.toFixed(1));

function labelPosition(direction, radius) {
  if (direction === 's') return `x="0" y="${round(radius + 12)}" text-anchor="middle"`;
  if (direction === 'e') return `x="${round(radius + 5)}" y="4" text-anchor="start"`;
  if (direction === 'w') return `x="${round(-radius - 5)}" y="4" text-anchor="end"`;
  return `x="0" y="${round(-radius - 6)}" text-anchor="middle"`;
}

const formatTrend = trend => `${trend > 0 ? '+' : ''}${trend}%`;

const SEVERITY_WORDS = STATUS_WORDS;

// The dark land and graticule behind the network. Same outline as the
// homepage map, painted for the command center's dark screen.
export function landSvg(topology, view) {
  const land = landPath(landRings(topology), view);
  const graticule = graticulePath(view, { west: -180, east: 180, south: -60, north: 84 });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${view.width} ${view.height}">`
    + `<path d="${graticule}" fill="none" stroke="#9fb4c7" stroke-opacity=".08" stroke-width=".6"/>`
    + `<path d="${land}" fill="#1d2732" fill-rule="evenodd" stroke="#33414f" stroke-width=".5" stroke-linejoin="round"/>`
    + '</svg>\n';
}

// The screen markup that tools/build-operations-center.mjs writes into
// demo/operations/index.html between its operations-center markers.
export function sectionMarkup(data, view, landSource) {
  const nodes = new Map(data.nodes.map(node => [node.id, node]));
  for (const route of data.routes) {
    if (!nodes.has(route.source) || !nodes.has(route.target)) throw Error(`Unknown city in route ${route.source} to ${route.target}`);
  }
  for (const alert of data.alerts) {
    if (!nodes.has(alert.node)) throw Error(`Unknown city in alert ${alert.node}`);
  }
  const kpis = data.kpis.map(kpi => {
    const value = kpi.kind === 'number' ? `<dd data-number="${kpi.value}">${kpi.value}</dd>`
      : kpi.kind === 'percent' ? `<dd data-percent="${kpi.value}">${kpi.value}%</dd>`
      : `<dd>${escape(kpi.value)}</dd>`;
    return `<div class="ops-kpi ops-kpi-${kpi.id}"><dt>${escape(kpi.label)}</dt>${value}</div>`;
  }).join('\n              ');
  const routes = data.routes.map((route, index) => {
    const d = routePath(nodes.get(route.source).coordinates, nodes.get(route.target).coordinates, view, 0.14);
    const duration = (4.1 + (index % 4) * 0.8).toFixed(1);
    const delay = (-(index * 1.1) % 5).toFixed(1);
    return `<path class="ops-route" d="${d}" stroke-width="${routeWidth(route.volume)}"/>`
      + `<path class="ops-pulse" d="${d}" pathLength="1" style="--pulse-duration: ${duration}s; --pulse-delay: ${delay}s"/>`;
  }).join('\n                ');
  // Paint calm nodes first and act-now nodes last, so the most important
  // gateway wins where touch targets overlap on the dense part of the map.
  const STATUS_PAINT_ORDER = { optimal: 0, warning: 1, critical: 2 };
  const marks = [...data.nodes].sort((a, b) => STATUS_PAINT_ORDER[a.status] - STATUS_PAINT_ORDER[b.status]).map((node, index) => {
    const [x, y] = view.toView(node.coordinates);
    const radius = nodeRadius(node.shipments);
    return `<a class="ops-node" href="#ops-${node.id}" data-node="${node.id}" data-status="${node.status}" aria-label="${escape(node.name)}: ${STATUS_WORDS[node.status]}" transform="translate(${round(x)} ${round(y)})">`
      + `<g class="ops-mark" style="--ring-delay: ${(-(index * 0.41) % 2.6).toFixed(2)}s">`
      + `<circle class="ops-hit" r="${round(radius + 8)}"/>`
      + `<circle class="ops-ring" r="${radius}"/>`
      + `<circle class="ops-dot" r="${radius}"/>`
      + `<text class="ops-label" ${labelPosition(node.label, radius)}>${escape(node.name)}</text>`
      + '</g></a>';
  }).join('\n                ');
  const alerts = data.alerts.map(alert => {
    const node = nodes.get(alert.node);
    return `<li class="ops-alert" data-severity="${alert.severity}"><a href="#ops-${node.id}" data-node="${node.id}">`
      + `<span class="ops-alert-word">${SEVERITY_WORDS[alert.severity]}</span>`
      + `<span class="ops-alert-title">${escape(alert.title)}</span>`
      + `<span class="ops-alert-detail">${escape(alert.detail)}</span></a></li>`;
  }).join('\n                  ');
  const feed = data.feed.map(event => `<li><time>${escape(event.time)}</time><span>${escape(event.text)}</span></li>`).join('\n                  ');
  const cards = data.nodes.map(node => {
    const links = data.routes
      .filter(route => route.source === node.id || route.target === node.id)
      .map(route => {
        const other = nodes.get(route.source === node.id ? route.target : route.source);
        return `<li><a href="#ops-${other.id}" data-node="${other.id}">${escape(other.name)}</a> <span class="ops-volume"><span data-number="${route.volume}">${route.volume}</span> a week</span></li>`;
      }).join('');
    return `<article class="ops-card" id="ops-${node.id}" data-node="${node.id}" tabindex="-1" aria-labelledby="ops-${node.id}-name">
                    <div class="ops-card-head">
                      <div><h4 id="ops-${node.id}-name">${escape(node.name)}</h4><p class="ops-card-role">${escape(node.role)} · ${escape(node.country)}</p></div>
                      <a class="ops-card-close" href="#operations-screen" data-mr-button="plain" aria-label="Close">×</a>
                    </div>
                    <p class="ops-card-status" data-status="${node.status}">${STATUS_WORDS[node.status]}</p>
                    <dl class="ops-card-facts">
                      <div><dt>Shipments this week</dt><dd data-number="${node.shipments}">${node.shipments}</dd></div>
                      <div><dt>On time</dt><dd data-percent="${node.onTime}">${node.onTime}%</dd></div>
                      <div><dt>Change from last week</dt><dd data-trend="${node.trend}">${formatTrend(node.trend)}</dd></div>
                    </dl>
                    <p class="ops-card-event"><span class="ops-card-event-label">Latest event</span> <span class="ops-card-event-text">${escape(node.lastEvent)}</span></p>
                    <h5>Routes</h5>
                    <ul class="ops-card-links">${links}</ul>
                  </article>`;
  }).join('\n                ');
  return `<div class="ops-screen" id="operations-screen" data-ops-center>
        <link rel="stylesheet" href="/css/operations-center.css" fetchpriority="low">
        <div class="ops-topbar">
          <p class="ops-screen-title">Network overview</p>
          <p class="ops-badge">Model with example data</p>
          <p class="ops-clock"><span class="ops-clock-label">Network time</span> <time data-ops-clock datetime="2026-12-10T14:32:00+01:00">14:32</time></p>
        </div>
        <dl class="ops-kpis">
              ${kpis}
        </dl>
        <div class="ops-body">
          <figure class="ops-map">
            <div class="ops-canvas" style="aspect-ratio: ${view.width} / ${view.height}">
              <img class="ops-land" src="${landSource}" width="${view.width}" height="${view.height}" alt="" loading="lazy" decoding="async">
              <svg class="ops-svg" viewBox="0 0 ${view.width} ${view.height}" role="group" aria-label="Gateways, hubs and shipping routes">
                <g class="ops-routes" aria-hidden="true">
                ${routes}
                </g>
                <g class="ops-nodes">
                ${marks}
                </g>
              </svg>
              <div class="ops-tooltip" role="tooltip" id="ops-tooltip" hidden></div>
            </div>
            <figcaption class="ops-legend">
              <ul>
                <li><span class="ops-dot-key" data-status="optimal" aria-hidden="true"></span>On schedule</li>
                <li><span class="ops-dot-key" data-status="warning" aria-hidden="true"></span>Watch</li>
                <li><span class="ops-dot-key" data-status="critical" aria-hidden="true"></span>Act now</li>
                <li><span class="ops-line-key" aria-hidden="true"></span>Thicker line, more shipments</li>
              </ul>
              <button class="ops-motion" data-mr-button="plain" type="button" data-label-pause="Pause motion" data-label-play="Play motion" hidden>Pause motion</button>
            </figcaption>
          </figure>
          <div class="ops-side">
            <section class="ops-panel" aria-labelledby="ops-exceptions-title">
              <h3 id="ops-exceptions-title">Exceptions</h3>
              <ul class="ops-alerts">
                  ${alerts}
              </ul>
            </section>
            <section class="ops-panel" aria-labelledby="ops-feed-title">
              <h3 id="ops-feed-title">Latest events</h3>
              <ol class="ops-feed">
                  ${feed}
              </ol>
            </section>
          </div>
        </div>
        <div class="ops-details">
          <p class="ops-hint">Pick a gateway or an exception to see its week and routes.</p>
                ${cards}
        </div>
      </div>`;
}

export function buildView(data) {
  return frame(data.view);
}
