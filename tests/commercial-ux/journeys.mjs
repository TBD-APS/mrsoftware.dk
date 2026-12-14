// Public top tasks and budgets are written before the screens. Form entry does
// not count as clicks. Workslip is no longer a product, so it has no journey here.
export const journeys = [
  {
    id: 'demo-directory', task: 'Open the exact Roady exception from the directory', start: '',
    budget: { clicks: 1, fields: 0 },
    steps: [{ click: 'link', name: 'Try Roady' }],
    done: { route: 'roady/exceptions/exc-1042/', text: [['h1', /Pickup delayed at North Terminal/]], inView: 'h1' },
  },
  {
    id: 'tradey-offer', task: 'Approve an example offer and see its order', start: 'tradey/offers/offer-1048/',
    budget: { clicks: 2, fields: 0 },
    steps: [{ click: 'button', name: 'Approve offer' }],
    done: { route: 'tradey/orders/order-1048/', text: [['#scenario-result', /Order created/]], inView: '#scenario-result' },
  },
  {
    id: 'shippy-delivery', task: 'Complete a delivery and see its proof', start: 'shippy/shipments/shp-2048/',
    budget: { clicks: 2, fields: 1 },
    steps: [{ fill: 'Received by', value: 'Alex Jensen' }, { click: 'button', name: 'Complete delivery' }],
    done: { route: 'shippy/shipments/shp-2048/', text: [['#scenario-result', /Delivered to Alex Jensen/], ['#history', /Proof of delivery/]], inView: '#scenario-result' },
  },
  {
    id: 'package-enquiry', task: 'Choose a package and request a quote', start: 'pricing/',
    budget: { clicks: 3, fields: 3 },
    steps: [{ click: 'link', name: 'Choose Shippy Track' }, { fill: 'Company', value: 'Holm & Co' }, { fill: 'Your name', value: 'Alex Jensen' }, { fill: 'Email', value: 'alex@example.test' }, { click: 'button', name: 'Request a quote' }],
    done: { route: /pricing\/\?product=shippy&package=shippy-track#enquiry/, text: [['#enquiry-result', /Request received/]], inView: '#enquiry-result' },
  },
  {
    id: 'reset-demo', task: 'Reset the Shippy example', start: 'shippy/shipments/shp-2048/',
    budget: { clicks: 1, fields: 0 },
    steps: [{ click: 'button', name: 'Start over' }],
    done: { route: 'shippy/shipments/shp-2048/', text: [['#scenario-result', /The original example is ready again/], ['#history', /Shipment in transit/]], inView: '#scenario-result' },
  },
];
