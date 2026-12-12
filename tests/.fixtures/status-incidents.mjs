// Synthetic incidents for local tests and screenshots only. Never copy into the editorial list.
export const fixtureIncidents = [
  {
    audience: 'public', approval: 'approved', product: 'workslip', status: 'resolved',
    updatedAt: '2026-12-10T08:00:00Z',
    impact: {
      da: 'Testeksempel: Eksport af arbejdsrapporter virkede ikke. Eksporten virker igen.',
      en: 'Test example: Work report exports failed. Exports are working again.',
    },
  },
  {
    audience: 'public', approval: 'approved', product: 'shippy', status: 'fixing',
    updatedAt: '2026-12-11T14:30:00Z',
    impact: {
      da: 'Testeksempel: Nogle fragtlabels vises med forsinkelse.',
      en: 'Test example: Some shipment labels are delayed.',
    },
    workaround: {
      verified: true,
      text: { da: 'Åbn forsendelsen og hent labelen igen.', en: 'Open the shipment and download the label again.' },
    },
  },
  {
    audience: 'public', approval: 'approved', product: 'tradey', status: 'investigating',
    updatedAt: '2026-12-11T10:00:00Z',
    impact: {
      da: 'Testeksempel: Visse ordreoversigter indlæses langsomt.',
      en: 'Test example: Some order lists are slow to load.',
    },
  },
];
