async function availabilityOnly(client, jid) {
  const whatsappAvailable = await client.isRegisteredUser(jid);
  return { whatsappAvailable, sent: false };
}

module.exports = availabilityOnly;
