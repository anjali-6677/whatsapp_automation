const { cleanNumbers } = require('../cleanNumbers');

test('cleanNumbers cleans phone numbers without skipping', () => {
  const data = [
    { Phone: '9876543210' },
    { 'Phone Number': '+91 9876543211' },
    { 'Mobile Number': '(987) 654-3212' },
    { Phone: '9876543210' },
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

test('cleanNumbers handles UAE numbers correctly', () => {
  const data = [
    { Phone: '0501234567' },
    { 'Phone Number': '509876543' }
  ];
  const result = cleanNumbers(data, '971');
  expect(result).toEqual(['971501234567', '971509876543']);
});

test('cleanNumbers detects phone fields case-insensitively', () => {
  const data = [
    { 'phone number': '2345678901' },
    { PHONE: '5678901234' }
  ];
  const result = cleanNumbers(data, '1');
  expect(result).toEqual(['12345678901', '15678901234']);
});
