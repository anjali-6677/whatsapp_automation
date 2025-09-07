const { personalizeMessage } = require('../personalizeMessage');

describe('personalizeMessage', () => {
  const row = {
    Phone: '919876543210',
    companyName: 'Mehta Steels',
    director_name: 'Mr. Sandeep Mehta'
  };

  test('company variants', () => {
    expect(personalizeMessage('Hi {companyName}', row)).toBe('Hi Mehta Steels');
    expect(personalizeMessage('Hi {company_name}', row)).toBe('Hi Mehta Steels');
    expect(personalizeMessage('Hi {company-name}', row)).toBe('Hi Mehta Steels');
    expect(personalizeMessage('Hi { company name }', row)).toBe('Hi Mehta Steels');
  });

  test('director variants', () => {
    expect(personalizeMessage('Dear {director_name}', row)).toBe('Dear Mr. Sandeep Mehta');
    expect(personalizeMessage('Dear {directorName}', row)).toBe('Dear Mr. Sandeep Mehta');
    expect(personalizeMessage('Dear {director-name}', row)).toBe('Dear Mr. Sandeep Mehta');
    expect(personalizeMessage('Dear { director name }', row)).toBe('Dear Mr. Sandeep Mehta');
  });

  test('case-insensitive & spaces', () => {
    expect(personalizeMessage('Hello {Director_Name}', row)).toBe('Hello Mr. Sandeep Mehta');
    expect(personalizeMessage('Hello {   company   name   }', row)).toBe('Hello Mehta Steels');
  });

  test('missing fields -> empty string', () => {
    expect(personalizeMessage('Hi {unknown}', row)).toBe('Hi ');
    expect(personalizeMessage('Hi {director}', {})).toBe('Hi ');
  });

  test('multiple placeholders', () => {
    expect(personalizeMessage('Hi {companyName} – forward to {director_name}.', row))
      .toBe('Hi Mehta Steels – forward to Mr. Sandeep Mehta.');
  });

  test('escaped braces keep literal', () => {
    expect(personalizeMessage('Use \\{director_name} literally', row))
      .toBe('Use {director_name} literally');
  });
});
