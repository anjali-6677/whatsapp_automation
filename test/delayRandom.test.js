const delayRandom = require('../delayRandom');

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(global, 'setTimeout');
});

afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
});

test('delayRandom resolves within the specified range', async () => {
  const mockEvent = { sender: { send: jest.fn() } };
  const promise = delayRandom(1, 3, mockEvent);
  expect(setTimeout).toHaveBeenCalledTimes(1);
  const delay = setTimeout.mock.calls[0][1];
  expect(delay).toBeGreaterThanOrEqual(1000);
  expect(delay).toBeLessThanOrEqual(3000);
  jest.advanceTimersByTime(delay);
  await expect(promise).resolves.toBeUndefined();
});
