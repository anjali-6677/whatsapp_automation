const availabilityOnly = require('../availabilityOnly');

test('checks availability without sending', async () => {
  const calls = [];
  const client = {
    isRegisteredUser: async (jid) => { calls.push(['isRegisteredUser', jid]); return true; },
    sendMessage: async () => { calls.push(['sendMessage']); }
  };
  const res = await availabilityOnly(client, '123@c.us');
  expect(res).toEqual({ whatsappAvailable: true, sent: false });
  expect(calls).toEqual([['isRegisteredUser', '123@c.us']]);
});
