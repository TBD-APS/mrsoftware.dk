// The homepage hero film: the shipment map from data/world-map.json drawn with
// React and deck.gl, then recorded frame by frame by
// tools/record-world-map-film.mjs. This app is a drawing tool only. It is never
// published (tools/** is in .assetsignore), so the public site loads no React
// and no deck.gl: it plays the recorded MP4.
//
//   npm run film:world-map:preview   watch it in real time
//   npm run film:world-map           record the MP4 and posters
//
// Everything moves on a period of LOOP seconds, so the last frame runs straight
// into the first. The film shows no figures: the map's numbers are example data.
import { createElement as h, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DeckGL } from '@deck.gl/react';
import { MapView } from '@deck.gl/core';
import { PathLayer, ScatterplotLayer, SolidPolygonLayer, TextLayer } from '@deck.gl/layers';
import { TripsLayer } from '@deck.gl/geo-layers';
import topology from 'world-atlas/land-110m.json';
import data from '../../data/world-map.json';
import { landPolygons } from '../world-map.mjs';
import geistUrl from '../../assets/fonts/geist-variable.woff2?url';

export const LOOP = 12;
const TAU = Math.PI * 2;
const params = new URLSearchParams(location.search);
const variant = params.get('variant') === 'compact' ? 'compact' : 'wide';
const capture = params.has('capture');

// Control Tower palette as RGB, tuned for the dark hero canvas.
const NIGHT = [18, 24, 33];
const PAPER = [242, 240, 236];
const LAND = [53, 64, 77];
const LAND_EDGE = [83, 98, 116];
const GRID = [199, 208, 220, 16];
const ROUTE = [215, 224, 233, 70];
const ACCENT = [218, 75, 98];
const STATUS = {
  optimal: { fill: [79, 214, 155], edge: [158, 239, 202] },
  warning: { fill: [255, 193, 84], edge: [255, 222, 157] },
  critical: { fill: [255, 107, 100], edge: [255, 174, 165] },
};

// Tuned for the recording sizes in tools/record-world-map-film.mjs: wide is
// drawn at 640 x 400 CSS pixels, compact at 384 x 288.
const CAMERA = {
  wide: { longitude: 20, latitude: 30, zoom: 0.88, pitch: 46, bearing: -4, sway: 4, drift: 3, label: 13, dot: 1 },
  compact: { longitude: 21, latitude: 29, zoom: 0.12, pitch: 34, bearing: -3, sway: 0, drift: 0, label: 10.5, dot: 0.75 },
}[variant];

const land = landPolygons(topology).filter(polygon => {
  // Antarctica sits far outside the frame; leaving it out keeps tessellation quick.
  const lats = polygon[0].map(point => point[1]);
  return Math.max(...lats) > -60;
});

const nodes = new Map(data.nodes.map(node => [node.id, node]));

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

// The grid and land outlines never change with time, so they are built once
// instead of being handed to deck.gl as fresh arrays on every animation frame.
const GRATICULE = graticule();
const LAND_OUTLINES = land.flat();

// Each route is a raised curve: straight in longitude and latitude, lifted by a
// sine so short hops stay low and long ones arc high.
function routeCurve(source, target, steps = 72) {
  const distance = Math.hypot(target[0] - source[0], target[1] - source[1]);
  const lift = Math.min(3_200_000, 34_000 * distance);
  const points = [];
  for (let step = 0; step <= steps; step += 1) {
    const s = step / steps;
    points.push([
      source[0] + (target[0] - source[0]) * s,
      source[1] + (target[1] - source[1]) * s,
      Math.sin(Math.PI * s) * lift,
    ]);
  }
  return { points, distance };
}

const routes = data.routes.map((route, index) => {
  const { points, distance } = routeCurve(nodes.get(route.source).coordinates, nodes.get(route.target).coordinates);
  return { ...route, index, points, distance };
});

// Two pulses a loop on each route, with copies one loop earlier and later so
// the pulse that leaves the end of the loop is the one that starts it.
const trips = routes.flatMap(route => {
  const duration = Math.min(5.5, 1.6 + route.distance / 40);
  const first = (route.index * 1.37) % LOOP;
  return [first, first + LOOP / 2].flatMap(start => [-LOOP, 0, LOOP].map(shift => ({
    path: route.points,
    timestamps: route.points.map((_, step) => start + shift + duration * step / (route.points.length - 1)),
    width: route.volume,
  })));
});

const radius = node => CAMERA.dot * Math.min(9, Math.max(4.5, Math.sqrt(node.shipments) / 3.6));
const labelOffset = node => {
  const r = radius(node) + 6;
  return { n: [0, -r - 4], s: [0, r + 4], e: [r + 2, 0], w: [-r - 2, 0] }[node.label] ?? [0, -r];
};
const labelAnchor = node => ({ e: 'start', w: 'end' }[node.label] ?? 'middle');
const labelBaseline = node => ({ n: 'bottom', s: 'top' }[node.label] ?? 'center');

function camera(time) {
  const angle = TAU * time / LOOP;
  return {
    longitude: CAMERA.longitude + CAMERA.drift * Math.sin(angle),
    latitude: CAMERA.latitude + 1.2 * Math.cos(angle),
    zoom: CAMERA.zoom + 0.05 * Math.sin(angle * 2),
    pitch: CAMERA.pitch + 3 * Math.sin(angle + 1),
    bearing: CAMERA.bearing + CAMERA.sway * Math.sin(angle),
  };
}

// Layers draw in order, on top of each other, so ports and labels are never
// cut by the land or the arcs (luma.gl v9 parameters).
const FLAT = { depthCompare: 'always', depthWriteEnabled: false };

function layers(time) {
  const ringPhase = (node, index) => {
    const period = node.status === 'critical' ? LOOP / 6 : LOOP / 4;
    return ((time / period) + index * 0.29) % 1;
  };
  const rings = data.nodes.map((node, index) => ({ node, phase: ringPhase(node, index) }));
  return [
    new PathLayer({
      id: 'graticule',
      parameters: FLAT,
      data: GRATICULE,
      getPath: line => line,
      getColor: GRID,
      getWidth: 1,
      widthUnits: 'pixels',
    }),
    new SolidPolygonLayer({
      id: 'land',
      parameters: FLAT,
      data: land,
      getPolygon: polygon => polygon,
      getFillColor: LAND,
      filled: true,
    }),
    new PathLayer({
      id: 'coast',
      parameters: FLAT,
      data: LAND_OUTLINES,
      getPath: ring => ring,
      getColor: LAND_EDGE,
      getWidth: 1,
      widthUnits: 'pixels',
    }),
    new PathLayer({
      id: 'routes',
      parameters: FLAT,
      data: routes,
      getPath: route => route.points,
      getColor: ROUTE,
      getWidth: route => 1 + Math.sqrt(route.volume) / 9,
      widthUnits: 'pixels',
      capRounded: true,
      jointRounded: true,
    }),
    new TripsLayer({
      id: 'route-glow',
      parameters: FLAT,
      data: trips,
      getPath: trip => trip.path,
      getTimestamps: trip => trip.timestamps,
      getColor: [...ACCENT, 48],
      getWidth: trip => 10.5 + Math.sqrt(trip.width) / 7,
      widthUnits: 'pixels',
      capRounded: true,
      jointRounded: true,
      trailLength: 1.1,
      currentTime: time,
    }),
    new TripsLayer({
      id: 'pulses',
      parameters: FLAT,
      data: trips,
      getPath: trip => trip.path,
      getTimestamps: trip => trip.timestamps,
      getColor: ACCENT,
      getWidth: trip => 2.5 + Math.sqrt(trip.width) / 7,
      widthUnits: 'pixels',
      capRounded: true,
      jointRounded: true,
      trailLength: 1.1,
      currentTime: time,
    }),
    new ScatterplotLayer({
      id: 'home-hub',
      parameters: FLAT,
      data: data.nodes.filter(node => node.id === 'aarhus'),
      getPosition: node => node.coordinates,
      getRadius: node => radius(node) + 8,
      getLineColor: [...PAPER, 165],
      getLineWidth: 1.25,
      radiusUnits: 'pixels',
      lineWidthUnits: 'pixels',
      stroked: true,
      filled: false,
      billboard: true,
    }),
    new ScatterplotLayer({
      id: 'rings',
      parameters: FLAT,
      data: rings,
      getPosition: ring => ring.node.coordinates,
      getRadius: ring => radius(ring.node) * (1 + 1.9 * ring.phase),
      getLineColor: ring => [...STATUS[ring.node.status].edge, Math.round(170 * (1 - ring.phase))],
      getLineWidth: 1.5,
      radiusUnits: 'pixels',
      lineWidthUnits: 'pixels',
      stroked: true,
      filled: false,
      billboard: true,
      updateTriggers: { getRadius: time, getLineColor: time },
    }),
    new ScatterplotLayer({
      id: 'ports',
      parameters: FLAT,
      data: data.nodes,
      getPosition: node => node.coordinates,
      getRadius: radius,
      getFillColor: node => STATUS[node.status].fill,
      getLineColor: node => STATUS[node.status].edge,
      getLineWidth: 1.5,
      radiusUnits: 'pixels',
      lineWidthUnits: 'pixels',
      stroked: true,
      billboard: true,
    }),
    new TextLayer({
      id: 'labels',
      parameters: FLAT,
      data: data.nodes,
      getPosition: node => node.coordinates,
      getText: node => node.name,
      getSize: node => node.id === 'aarhus' ? CAMERA.label + 1 : CAMERA.label,
      getColor: PAPER,
      getPixelOffset: labelOffset,
      getTextAnchor: labelAnchor,
      getAlignmentBaseline: labelBaseline,
      fontFamily: 'Geist, system-ui, sans-serif',
      fontWeight: 600,
      characterSet: 'auto',
      fontSettings: { sdf: true, fontSize: 64, buffer: 6 },
      outlineWidth: 4,
      outlineColor: [...NIGHT, 255],
    }),
  ];
}

function Film() {
  const [time, setTime] = useState(0);
  const pending = useRef(null);
  const shown = useRef(0);
  shown.current = time;

  useEffect(() => {
    if (capture) {
      // The recorder asks for one frame at a time and waits until it is drawn.
      // Asking for the time already on screen changes nothing, so deck.gl would
      // not draw again: that frame is already there.
      window.renderFilmFrame = requested => new Promise(resolve => {
        if (Math.abs(requested - shown.current) < 1e-9) {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          return;
        }
        pending.current = { time: requested, resolve };
        setTime(requested);
      });
      return undefined;
    }
    let frame = 0;
    const start = performance.now();
    const tick = now => {
      setTime(((now - start) / 1000) % LOOP);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return h(DeckGL, {
    views: new MapView({ repeat: false }),
    viewState: camera(time),
    controller: false,
    layers: layers(time),
    style: { background: `rgb(${NIGHT.join(',')})` },
    onAfterRender: () => {
      const request = pending.current;
      if (request && Math.abs(shown.current - request.time) < 1e-9) {
        pending.current = null;
        requestAnimationFrame(() => request.resolve());
      }
    },
  });
}

// The site's own Geist, so labels match the page around the film.
document.fonts.add(await new FontFace('Geist', `url(${geistUrl})`, { weight: '100 900' }).load());
createRoot(document.getElementById('film')).render(h(Film));
window.filmLoop = LOOP;
