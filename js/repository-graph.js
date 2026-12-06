// Relations recorded by the repositories' manifests and product documentation.
const connections = [
  ...['website', 'guessy', 'filey', 'producey', 'roady', 'saley', 'shippy', 'shoppy', 'speccy', 'supporty', 'tradey', 'workslip', 'zavn']
    .map(repo => [repo, 'boney', 'components']),
  ...['filey', 'guessy', 'producey', 'roady', 'shippy', 'shoppy', 'speccy', 'supporty', 'tradey']
    .map(repo => [repo, 'authy', 'signIn']),
  ['boney', 'authy', 'contract'],
  ['greeny', 'shippy', 'contract'],
  ['platform', 'roady', 'contract'],
  ['saley', 'website', 'origin'],
  ['website', 'workslip', 'product'],
];

export function showRepositoryGraph(repositories) {
  const graph = document.querySelector('#repository-graph');
  const network = graph.querySelector('#repository-network');
  const map = graph.querySelector('.repository-map');
  const nodes = graph.querySelector('.repository-nodes');
  const canvas = graph.querySelector('canvas');
  const context = canvas.getContext('2d');
  const heading = graph.querySelector('.repository-connections h3');
  const list = graph.querySelector('.repository-connections ul');
  const empty = graph.querySelector('.repository-connections p');
  const names = new Map(repositories);
  const edges = connections.filter(([from, to]) => names.has(from) && names.has(to));
  const buttons = new Map(repositories.map(([id, name]) => {
    const button = document.createElement('button');
    button.className = 'repository-node';
    button.type = 'button';
    button.dataset.mrButton = 'plain';
    button.textContent = name;
    button.dataset.repository = id;
    button.addEventListener('click', () => select(id));
    return [id, button];
  }));
  let selected;

  function draw() {
    if (!context) return;
    const bounds = map.getBoundingClientRect();
    const scale = window.devicePixelRatio || 1;
    canvas.width = Math.round(bounds.width * scale);
    canvas.height = Math.round(bounds.height * scale);
    context.scale(scale, scale);
    const styles = getComputedStyle(map);
    const positions = new Map([...buttons].map(([id, button]) => {
      const rect = button.getBoundingClientRect();
      return [id, [rect.left + rect.width / 2 - bounds.left, rect.top + rect.height / 2 - bounds.top]];
    }));

    for (const active of [false, true]) {
      context.strokeStyle = styles.getPropertyValue(active ? '--selected-edge' : '--idle-edge').trim();
      context.lineWidth = active ? 2 : 1;
      context.beginPath();
      for (const [from, to] of edges) {
        if ((from === selected || to === selected) !== active) continue;
        context.moveTo(...positions.get(from));
        context.lineTo(...positions.get(to));
      }
      context.stroke();
    }
  }

  function select(id) {
    selected = id;
    const related = edges.flatMap(([from, to, kind]) =>
      from === id ? [[to, kind]] : to === id ? [[from, kind]] : []);
    const neighbors = new Set(related.map(([repo]) => repo));
    for (const [repo, button] of buttons) {
      button.setAttribute('aria-pressed', String(repo === id));
      button.toggleAttribute('data-connected', neighbors.has(repo));
    }
    heading.textContent = names.get(id);
    list.replaceChildren(...related.map(([repo, kind]) => {
      const item = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = graph.dataset['graph' + kind[0].toUpperCase() + kind.slice(1)];
      item.append(names.get(repo) + ' ', label);
      return item;
    }));
    empty.hidden = related.length > 0;
    empty.textContent = graph.dataset.graphEmpty;
    draw();
  }

  nodes.replaceChildren(...buttons.values());
  network.hidden = false;
  select(names.has('boney') ? 'boney' : repositories[0][0]);
  new ResizeObserver(draw).observe(map);
}
