import { createElement as h, useState } from 'react';

// This module replaces the voice transport only in the Playwright test build.
// It is never an entry or dependency of the commercial release.
export function VoiceConversation({ talkLabel, openSession, onBusyChange, clientTools }) {
  const [live, setLive] = useState(false);
  const [notice, setNotice] = useState('');
  return h('div', {},
    h('button', { type: 'button', onClick: async () => {
      try {
        const session = await openSession(new AbortController().signal);
        if (session.token !== 'synthetic-test-session') throw new Error('Wrong fixture token');
        setLive(true); onBusyChange(true);
      } catch { setNotice('Fixture session rejected'); }
    } }, talkLabel),
    live && h('button', { type: 'button', onClick: async () => setNotice(await clientTools.set_follow_up({ date: '2030-12-05' })) }, 'Send testudsagn'),
    notice && h('p', { role: 'status' }, notice));
}
