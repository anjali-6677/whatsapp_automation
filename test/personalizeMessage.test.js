const { personalizeMessage } = require('../personalizeMessage');
const { getMappedValue } = require('../getCompanyName');

test('replaces company name placeholders with company name', () => {
  expect(personalizeMessage({ companyName: 'Acme' }, 'Hi {companyName}')).toBe('Hi Acme');
  expect(personalizeMessage({ companyName: 'Beta' }, 'Hi { companyName }')).toBe('Hi Beta');
  expect(personalizeMessage({ companyName: 'Gamma' }, 'Hi {companyName }!')).toBe('Hi Gamma!');
  expect(personalizeMessage({ companyName: 'Delta' }, 'Hi { companyName}!')).toBe('Hi Delta!');
  expect(personalizeMessage({ companyName: 'Epsilon' }, 'Hi {company name}')).toBe('Hi Epsilon');
  expect(personalizeMessage({ companyName: 'Zeta' }, 'Hi { company name }!')).toBe('Hi Zeta!');
  expect(personalizeMessage({ companyName: 'Eta' }, 'Hi {company_name}')).toBe('Hi Eta');
  expect(personalizeMessage({ companyName: 'Theta' }, 'Hi { company-name }')).toBe('Hi Theta');

  expect(personalizeMessage({ company: 'Iota' }, 'Hi {company}')).toBe('Hi Iota');
  expect(personalizeMessage({ company: 'Kappa' }, 'Hi { company }!')).toBe('Hi Kappa!');
  expect(personalizeMessage({ company: 'Lambda' }, 'Hi {company }')).toBe('Hi Lambda');
  expect(personalizeMessage({ company: 'Mu' }, 'Hi { company}')).toBe('Hi Mu');
});

test('works with "Company Name" header mapping', () => {
  const row = { 'Company Name': '  Acme  ', 'Phone Number': '123' };
  const contact = {
    companyName: getMappedValue(row, [
      'companyName',
      'company',
      'company name',
      'company_name',
      'company-name'
    ]),
    phone: getMappedValue(row, ['phone', 'phone number', 'mobile', 'whatsapp'])
  };
  expect(contact.companyName).toBe('Acme');
  expect(contact.phone).toBe('123');
  expect(personalizeMessage(contact, 'Hi {companyName}, your number is {phone}.'))
    .toBe('Hi Acme, your number is {phone}.');
});
