# The order example on mrsoftware.dk

The product list links to `/products/shippy/#order-map` in the current language.
Customers can select any of the four handovers, distinguish a port arrival from a
final delivery, and continue to the existing enquiry form with Shippy selected.
The Markdown page carries the same order, places, times and contact address.

MR-10482 is a simulated example. Its four stops are part of the site build. There is
no lookup field, customer record, location permission, public vehicle feed, browser
map SDK, new ad event or additional script. The schematic route uses Natural Earth
public domain geography. Do not upload real orders to the public content bundle.

## Updating the Mappy export

The export format is v1. The source revision is 91bc25f40f16a41e2700ebe9de509c2c5b328dcc.
Take the two files from the same reviewed Mappy export. Copy order-map.json to
`tools/order-map.json` and order-map.css to `css/mappy-order.css`.
The HTML in the kit is treated like other reviewed source code. No CMS input
or submitted customer text is evaluated as markup. Refresh both file digests
and check the language slots and the time zone when changing the route.

| Asset | SHA-256 |
| --- | --- |
| order-map.json | ef76b08a67c9c6682af0b94cc4e7188d61052dd057575af2cc19b4e0ca142136 |
| order-map.css | 27c5958b350606a1c699ed4d858067d20d844ebff1d088e9fc2569fe0e88716e |

Run `node --test tests/azure-public-origin.test.mjs tests/azure-whatsapp-contact.test.mjs`
and `npm run test:browser -- order-map follow-the-parcel`. The browser journey uses
the packaged minimum origin, follows the home link, exercises keyboard and pointer
selection, checks the preselected form without sending it and repeats the stop
selection in all seven languages without JavaScript.
