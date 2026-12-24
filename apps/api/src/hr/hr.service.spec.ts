import { leaveDays } from './hr.service';

describe('leave day counting', () => {
  it('counts a single day as one', () => {
    expect(leaveDays(new Date('2026-12-24'), new Date('2026-12-24'))).toBe(1);
  });
  it('counts both ends inclusively', () => {
    expect(leaveDays(new Date('2026-12-24'), new Date('2026-12-26'))).toBe(3);
  });
  it('is not fooled by a daylight-saving boundary', () => {
    expect(leaveDays(new Date('2026-03-28'), new Date('2026-03-30'))).toBe(3);
  });
  it('works across a month end', () => {
    expect(leaveDays(new Date('2026-01-30'), new Date('2026-02-02'))).toBe(4);
  });
});
