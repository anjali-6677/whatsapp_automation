const { cleanNumbers, normalizePhoneNumber } = require('../cleanNumbers');

test('normalizePhoneNumber formats raw inputs', () => {
  expect(normalizePhoneNumber('(987) 654-3212', '91')).toBe('919876543212');
  expect(normalizePhoneNumber('+91 9876543210', '91')).toBe('919876543210');
  expect(normalizePhoneNumber('91 9876543210', '91')).toBe('919876543210');
  expect(normalizePhoneNumber('invalid', '91')).toBe('91invalid');
  // UAE numbers should remove leading zeros and detect country code
  expect(normalizePhoneNumber('050 123 4567', '971')).toBe('971501234567');
  expect(normalizePhoneNumber('+971501234567', '971')).toBe('971501234567');
  expect(normalizePhoneNumber('971501234567', '971')).toBe('971501234567');
  expect(normalizePhoneNumber('+971 54 299 5555', '971')).toBe('971542995555');
  expect(normalizePhoneNumber('0542995555', '971')).toBe('971542995555');
  expect(normalizePhoneNumber('542995555', '971')).toBe('971542995555');
  expect(normalizePhoneNumber('00441234567890', '971')).toBe('971441234567890');
  expect(normalizePhoneNumber('+44 123 4567890', '971')).toBe('971441234567890');
  // numbers incorrectly starting with 1 should be corrected
  // numbers already starting with 1 remain unchanged with the provided country code
  expect(normalizePhoneNumber('1542995555', '971')).toBe('9711542995555');
});

test('cleanNumbers processes all contacts', () => {
  const data = [
    { Phone: '9876543210' },
    { 'Phone Number': '+91 9876543211' },
    { Mobile: '(987) 654-3212' },
    { 'Mobile Number': '9876543210' },
    { Mobile: 'invalid' }
  ];
  const result = cleanNumbers(data, '91');
  expect(result).toEqual([
    '919876543210',
    '919876543211',
    '919876543212',
    '919876543210',
    '91invalid'
  ]);
});
