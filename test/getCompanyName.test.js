const getCompanyName = require('../getCompanyName');
const { getMappedValue } = require('../getCompanyName');

test('getCompanyName extracts case-insensitive company fields', () => {
  expect(getCompanyName({ companyName: 'Acme' })).toBe('Acme');
  expect(getCompanyName({ Company: 'Beta' })).toBe('Beta');
  expect(getCompanyName({ 'Company Name': 'Gamma' })).toBe('Gamma');
  expect(getCompanyName({ 'Company-Name': 'Delta' })).toBe('Delta');
  expect(getCompanyName({ 'Company_Name': 'Epsilon' })).toBe('Epsilon');
  expect(getCompanyName({})).toBe('');
});

test('getMappedValue handles phone headers and trims values', () => {
  const row = { 'Phone Number': ' 123 ', Mobile: '456' };
  expect(getMappedValue(row, ['phone', 'phone number', 'mobile'])).toBe('123');
  const row2 = { company: '  ABC Corp  ' };
  expect(getMappedValue(row2, ['company'])).toBe('ABC Corp');
});
