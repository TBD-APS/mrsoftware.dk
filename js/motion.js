// The motion on every public page. The page marks what may move with data-mr-delight, and @mr-software/delight moves it.
// Both the package and its styles load after the page, so they never hold the first picture, and nothing is hidden
// before they are here. It stores nothing and sends nothing. Visitors who ask for reduced motion get the page as it
// stands and download neither.
function start() {
  const styles = document.createElement('link');
  styles.rel = 'stylesheet';
  styles.href = '/css/delight.css';
  styles.addEventListener('load', async () => (await import('./delight/index.js')).installDelight(), { once: true });
  document.head.append(styles);
}

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  if (document.readyState === 'complete') start();
  else addEventListener('load', start, { once: true });
}

// The order and its controls work independently of motion preferences.
const shipment = document.querySelector('#hero[data-example]');
if (shipment) import('./homepage.js').then(module => module.installShipment(shipment));
