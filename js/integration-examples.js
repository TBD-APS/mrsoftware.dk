'use strict';

const contacts = Array.from(document.querySelectorAll('#excel-example input[type="checkbox"]'));
const selection = document.getElementById('sample-contact-selection');
const danish = document.documentElement.lang === 'da';
const labels = window.MR_SOFTWARE_TRANSLATIONS || {};

function updateSelection() {
  const count = contacts.filter(contact => contact.checked).length;
  const phrase = count === 1 ? 'contact selected for import.' : 'contacts selected for import.';
  selection.textContent = `${count} ${danish ? labels[phrase] : phrase}`;
}

for (const contact of contacts) {
  contact.disabled = false;
  contact.addEventListener('change', updateSelection);
}
window.addEventListener('pageshow', updateSelection);

const approveReply = document.getElementById('approve-sample-reply');
const replyStatus = document.getElementById('sample-reply-status');

approveReply.hidden = false;
approveReply.addEventListener('click', () => {
  const message = 'Sample reply approved. No email was sent.';
  replyStatus.textContent = danish ? labels[message] : message;
  replyStatus.dataset.feedback = 'confirmed';
  approveReply.disabled = true;
});
