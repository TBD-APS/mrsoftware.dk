import { createElement as h, useCallback, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { VoiceConversation } from '@mr-software/voice/elevenlabs-react';
import '@mr-software/voice/styles.css';
import { apiJson } from '../api.mjs';
import { createFollowUpAction } from './assistant-follow-up.mjs';

const labels = {
  title: 'Salgsassistent', cancel: 'Annullér samtale', endCall: 'Afslut samtale',
  mute: 'Slå mikrofon fra', unmute: 'Slå mikrofon til', connecting: 'Opretter forbindelse…',
  muted: 'Mikrofonen er slået fra.', speaking: '{assistant} taler.', listening: 'Lytter…',
  ended: 'Samtalen er slut.', timeLimit: 'Samtalens tidsgrænse er nået.',
  connectFailed: 'Kunne ikke starte samtalen.', microphoneDenied: 'Giv adgang til mikrofonen for at tale.',
};
const dateLabel = new Intl.DateTimeFormat('da-DK', { dateStyle: 'full', timeZone: 'UTC' });

function SalesVoicePanel({ opportunity, action, proposal, onSaved }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const tools = useMemo(() => ({ set_follow_up: action.propose }), [action]);
  const onBusyChange = useCallback(busy => { if (!busy) action.cancel(); }, [action]);
  const openSession = useCallback(signal => apiJson('/api/backoffice/voice/session', {
    method: 'POST', body: { opportunityId: opportunity.id }, signal,
  }), [opportunity.id]);
  async function confirm(event) {
    if (!event.isTrusted || saving) return;
    setSaving(true); setError('');
    try {
      const result = await action.confirm(proposal);
      if (result) onSaved(result);
    } catch (failure) {
      setError(failure.status === 409
        ? 'Salgsmuligheden er ændret. Genindlæs den, før du prøver igen.'
        : 'Kunne ikke bekræfte, om datoen blev gemt. Genindlæs salgsmuligheden før et nyt forsøg.');
    } finally { setSaving(false); }
  }
  return h('section', { className: 'panel', 'aria-label': 'Salgsassistent' },
    h(VoiceConversation, {
      scopeKey: opportunity.id + ':' + opportunity.revision, assistantName: 'Salgsassistenten',
      introduction: 'Bed om en opfølgningsdato. Lyd sendes til ElevenLabs, når du ringer.',
      talkLabel: 'Tal med salgsassistenten', userLabel: 'Dig', language: 'da', labels,
      openSession, onBusyChange, clientTools: tools, describeError: e => e.status === 429 ? 'Salgsassistentens budget er opbrugt.' : labels.connectFailed,
    }),
    proposal && h('div', { role: 'group', 'aria-label': 'Bekræft ny opfølgning' },
      h('p', {}, h('strong', {}, proposal.title), ': ', dateLabel.format(new Date(proposal.date + 'T00:00:00Z'))),
      h('button', { type: 'button', className: 'button primary', onClick: confirm }, 'Bekræft dato'),
      h('button', { type: 'button', className: 'button secondary', onClick: action.cancel }, 'Afvis')),
    saving && h('p', { role: 'status' }, 'Gemmer…'),
    error && h('p', { role: 'alert' }, error),
  );
}

export function mountSalesVoice(target, opportunity, onSaved) {
  const root = createRoot(target);
  let active = true;
  const render = proposal => { if (active) root.render(h(SalesVoicePanel, { opportunity, action, proposal, onSaved: item => { if (active) onSaved(item); } })); };
  const action = createFollowUpAction({ opportunity, api: apiJson, showProposal: render });
  render(null);
  return () => { active = false; action.close(); root.unmount(); };
}
