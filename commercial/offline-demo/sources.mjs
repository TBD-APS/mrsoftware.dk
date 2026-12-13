// Fictional guides for the existing public walkthroughs, never product policy.
export const sources = {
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
  producey: {
    question: 'Where is lot LOT-OAT-32 stored?',
    documents: [{ id: 'seed', name: 'RCV-1042 Receiving Guide', pages: [
      'The opening balance for LOT-OAT-32 is 24 kg. The expected supplier receipt is 60 kg.',
      'Lot LOT-OAT-32 is stored in Dry store A. Posting the supplier receipt increases stock on hand by the quantity actually received.',
    ] }],
  },
  roady: {
    question: 'What time is the revised pickup for EXC-1042?',
    documents: [{ id: 'seed', name: 'EXC-1042 Dispatch Guide', pages: [
      'The dispatch desk owns exception EXC-1042. Acknowledge the loading delay before changing its state.',
      'The revised pickup for EXC-1042 is at 15:30 local time. Confirm this time with the dispatcher before resolving the exception.',
    ] }],
  },
};
