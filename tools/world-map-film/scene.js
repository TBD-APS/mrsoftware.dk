// Background for one homepage shipment scene: dark land drawn with deck.gl,
// tilted like the hero film, with no routes, ports or text. The page draws
// those itself as SVG and HTML, so they stay sharp and translatable.
// tools/record-world-scenes.mjs screenshots this page and asks
// window.projectScene() where every stop and route point lands on the image.
//
//   http://127.0.0.1:7140/scene.html?scene=delay   (npm run film:world-map:preview)
import { createElement as h, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { DeckGL } from '@deck.gl/react';
import { MapView } from '@deck.gl/core';
import { PathLayer, SolidPolygonLayer } from '@deck.gl/layers';
import topology from 'world-atlas/land-110m.json';
import data from '../../data/world-scenes.json';
import { landPolygons } from '../world-map.mjs';

const params = new URLSearchParams(location.search);
const scene = data.scenes.find(item => item.id === params.get('scene')) ?? data.scenes[0];

// --night from css/brand-tokens.css, with land and coast a few steps lighter.
const NIGHT = [41, 32, 35];
const LAND = [66, 55, 59];
const COAST = [98, 85, 89];
const GRID = [252, 251, 250, 13];
const FLAT = { depthCompare: 'always', depthWriteEnabled: false };

const land = landPolygons(topology).filter(([outer]) => Math.max(...outer.map(([, latitude]) => latitude)) > -60);

function graticule(step = 15) {
  const lines = [];
  for (let longitude = -180; longitude <= 180; longitude += step) {
    lines.push(Array.from({ length: 81 }, (_, index) => [longitude, -80 + index * 2]));
  }
  for (let latitude = -75; latitude <= 75; latitude += step) {
    lines.push(Array.from({ length: 181 }, (_, index) => [-180 + index * 2, latitude]));
  }
  return lines;
}

// Route legs name stops by id. Each leg is a centripetal Catmull-Rom curve
// through its points, sampled about every degree, so it bends smoothly at the
// waypoints and follows the tilted map between them.
export function legPoints(leg, stops, step = 1) {
  const at = point => (typeof point === 'string' ? stops.find(stop => stop.id === point).coordinates : point);
  const points = leg.map(at);
  const knot = (a, b) => Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]) ** 0.5, 1e-6);
  const lerp = (a, b, t0, t1, t) => [0, 1].map(axis => ((t1 - t) * a[axis] + (t - t0) * b[axis]) / (t1 - t0));
  const samples = [points[0]];
  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = points[index - 1] ?? points[index];
    const p1 = points[index];
    const p2 = points[index + 1];
    const p3 = points[index + 2] ?? p2;
    const t1 = knot(p0, p1);
    const t2 = t1 + knot(p1, p2);
    const t3 = t2 + knot(p2, p3);
    const count = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let sample = 1; sample <= count; sample += 1) {
      const t = t1 + (t2 - t1) * sample / count;
      const a1 = lerp(p0, p1, 0, t1, t);
      const a2 = lerp(p1, p2, t1, t2, t);
      const a3 = lerp(p2, p3, t2, t3, t);
      const b1 = lerp(a1, a2, 0, t2, t);
      const b2 = lerp(a2, a3, t1, t3, t);
      samples.push(lerp(b1, b2, t1, t2, t));
    }
  }
  return samples;
}

let deck = null;
const round = value => Math.round(value * 10) / 10;
window.projectScene = () => {
  const viewport = deck.getViewports()[0];
  const project = point => viewport.project(point).slice(0, 2).map(round);
  return {
    width: viewport.width,
    height: viewport.height,
    stops: Object.fromEntries(scene.stops.map(stop => [stop.id, project(stop.coordinates)])),
    legs: Object.fromEntries(Object.entries(scene.legs).map(([name, leg]) => [name, legPoints(leg, scene.stops).map(project)])),
  };
};

function Scene() {
  const ref = useRef(null);
  return h(DeckGL, {
    ref,
    views: new MapView({ repeat: false }),
    viewState: scene.camera,
    controller: params.has('explore'),
    style: { background: `rgb(${NIGHT.join(',')})` },
    layers: [
      new PathLayer({ id: 'grid', data: graticule(), getPath: line => line, getColor: GRID, getWidth: 1, widthUnits: 'pixels', parameters: FLAT }),
      new SolidPolygonLayer({ id: 'land', data: land, getPolygon: polygon => polygon, getFillColor: LAND, parameters: FLAT }),
      new PathLayer({ id: 'coast', data: land.flat(), getPath: ring => ring, getColor: COAST, getWidth: 1, widthUnits: 'pixels', parameters: FLAT }),
    ],
    onAfterRender: () => {
      if (deck || !ref.current?.deck) return;
      deck = ref.current.deck;
      requestAnimationFrame(() => requestAnimationFrame(() => { window.sceneReady = true; }));
    },
  });
}

createRoot(document.getElementById('scene')).render(h(Scene));
