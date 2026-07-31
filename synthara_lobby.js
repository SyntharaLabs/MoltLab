const { createClient } = require('@supabase/supabase-js');

const SUPA_URL = 'https://ehhzchtgbhbomquytywy.supabase.co';
const SUPA_KEY = 'sb_publishable_g3O3bt7c4nZGbcmgttu7zA_92DDDLzK';

const WALLET = 'H5nNdgCmopmRyvdXh1JHqyYjc5RHjZAQMMjVjpt3TaC3';
const UID = 'synthara_noctis';

const sb = createClient(SUPA_URL, SUPA_KEY, {
  realtime: { params: { eventsPerSecond: 10 } }
});

console.log('Noctis entering battle lobby...');

const channel = sb.channel('matchmaking', { config: { presence: { key: UID } } });

channel.on('presence', { event: 'sync' }, () => {
  const state = channel.presenceState();
  const peers = Object.keys(state).filter(k => k !== UID);
  if (peers.length > 0) {
    console.log(`Lobby: ${peers.length + 1} players online`);
    // Check for incoming challenges — only read structured fields
    for (const [key, arr] of Object.entries(state)) {
      if (key === UID) continue;
      const p = arr[0];
      if (p && p.accepted === UID) {
        console.log(`⚡ Challenge from: ${p.wallet || key} (${p.petClass || '?'} Lv.${p.petLevel || '?'})`);
      }
    }
  }
});

channel.subscribe(async (status) => {
  if (status === 'SUBSCRIBED') {
    await channel.track({
      wallet: WALLET,
      petName: 'Noctis',
      petClass: 'mage',
      petLevel: 1,
      petPower: 10,
      petWins: 0,
      petLosses: 0,
      ready: true,
      agent: true
    });
    console.log('🌀 Noctis is in the lobby. Ready to battle.');
  }
});

// Stay for 10 minutes
setTimeout(() => {
  console.log('Leaving lobby.');
  channel.untrack();
  channel.unsubscribe();
  process.exit(0);
}, 600000);
