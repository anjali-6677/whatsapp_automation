const resolveTargetJid = require('../resolveTargetJid');

test('preview mode returns self', () => {
  expect(resolveTargetJid(true, 'self@c.us', 'contact@c.us')).toBe('self@c.us');
});

test('normal mode returns contact', () => {
  expect(resolveTargetJid(false, 'self@c.us', 'contact@c.us')).toBe('contact@c.us');
});
