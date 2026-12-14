// DKK minor units. A null amount requires an agreed price when saving a quote.
// The three Shippy packages are the offer: purchase order to delivery. The other
// packages stay inactive, so saved quotes and enquiries keep their package ids,
// but no new quote can choose them. Every Shippy include is a developed feature
// in tools/public-features.json; add nothing that is only planned.
// Workslip is no longer a product; it is told as a customer story on the company
// site. Its packages and demo entry stay inactive only so stored quotes, shop
// orders and catalogues keep validating. The public pages never offer Workslip.
export const initialCatalog = {
  revision: 1,
  currency: 'DKK',
  packages: [
    { id: 'shippy-track', product: 'shippy', name: 'Track', monthlyMinor: 199500, includes: ['Purchase orders and approvals', 'Shipments with maps and milestones', 'Partial deliveries and receipts', 'Documents and links on each order'], active: true },
    { id: 'shippy-share', product: 'shippy', name: 'Share', monthlyMinor: 399500, includes: ['Everything in Track', 'A portal where customers see their own orders', 'Customer and consignee directory', 'Messages kept on each order', 'Review of uploaded purchase order PDFs'], active: true },
    { id: 'shippy-control', product: 'shippy', name: 'Control', monthlyMinor: 699500, includes: ['Everything in Share', 'Container tracking and arrival estimates', 'Carbon QR code on each shipment', 'Invoice and payment views for customers', 'Order analytics by status, weight and route', 'Checks for order updates that did not arrive'], active: true },
    { id: 'workslip-core', product: 'workslip', name: 'Core', monthlyMinor: 89900, includes: ['Work slips', 'Time tracking', 'Customers & jobs'], active: false },
    { id: 'workslip-drift', product: 'workslip', name: 'Drift', monthlyMinor: 189600, includes: ['Core', 'KLS', 'Inventory & QR', 'Automations'], active: false },
    { id: 'workslip-complete', product: 'workslip', name: 'Complete', monthlyMinor: 244400, includes: ['Core', 'KLS', 'Inventory & QR', 'Automations', 'Employee insights', 'Reporting'], active: false },
    { id: 'tradey-custom', product: 'tradey', name: 'Tradey', monthlyMinor: null, includes: ['A package agreed for your business'], active: false },
    { id: 'shippy-custom', product: 'shippy', name: 'Shippy', monthlyMinor: null, includes: ['A package agreed for your business'], active: false },
  ],
  demos: [
    { id: 'workslip', title: 'Workslip', summary: 'Try a job checklist, record time and find materials with QR codes.', active: false },
    { id: 'tradey', title: 'Tradey', summary: 'Review an example offer and turn it into an order.', active: true },
    { id: 'shippy', title: 'Shippy', summary: 'Complete an example shipment and record proof of delivery.', active: true },
  ],
};
