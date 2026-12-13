// Fictional guides for the existing public walkthroughs, never product policy.
export const sources = {
  workslip: {
    question: 'Where is material MAT-101 stored?',
    documents: [{ id: 'seed', name: 'WS-1042 Field Guide', pages: [
      'Before saving time for WS-1042, shut off the supply and check the connections. Record the minutes you spent on the job.',
      'Material MAT-101 is stored in Storage A, shelf 3. Scan the MAT-101 label to open its material record and adjust stock.',
    ] }],
  },
  tradey: {
    question: 'What quantity is in offer OFFER-1048?',
    documents: [{ id: 'seed', name: 'OFFER-1048 Handoff Guide', pages: [
      'OFFER-1048 lists a quantity of 120 kg and a total of DKK 2,400. Review the price and quantity before approving.',
      'Once approved, open order ORDER-1048 and review the order summary. This walkthrough does not send anything to a customer.',
    ] }],
  },
  shippy: {
    question: 'How many pallets are in shipment SHP-2048?',
    documents: [{ id: 'seed', name: 'SHP-2048 Delivery Guide', pages: [
      'Shipment SHP-2048 carries two pallets to Aarhus. Check the shipment reference before recording delivery.',
      'For proof of delivery, enter the name of the person who received the shipment. Save it before completing the delivery.',
    ] }],
  },
};
