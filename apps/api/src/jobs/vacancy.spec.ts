import { assertPublishable, assertVacancyInvariants, remainingVacancies, statusAfterFillChange, VacancyRuleError } from './vacancy';

describe('vacancy rules', () => {
  it('derives remaining vacancies from total minus filled', () => {
    expect(remainingVacancies({ totalVacancies: 10, filledVacancies: 4 })).toBe(6);
    expect(remainingVacancies({ totalVacancies: 0, filledVacancies: 0 })).toBe(0);
  });

  it('rejects filled greater than total', () => {
    expect(() => assertVacancyInvariants({ totalVacancies: 3, filledVacancies: 4 })).toThrow(VacancyRuleError);
  });

  it('rejects negative or fractional counts', () => {
    expect(() => assertVacancyInvariants({ totalVacancies: -1, filledVacancies: 0 })).toThrow(VacancyRuleError);
    expect(() => assertVacancyInvariants({ totalVacancies: 2.5, filledVacancies: 0 })).toThrow(VacancyRuleError);
  });

  it('refuses to silently reduce total below what is already filled', () => {
    expect(() =>
      assertVacancyInvariants(
        { totalVacancies: 4, filledVacancies: 4 },
        { totalVacancies: 10, filledVacancies: 5 },
      ),
    ).toThrow(/cannot be reduced below/);
  });

  it('refuses a silent reduction of total vacancies', () => {
    expect(() =>
      assertVacancyInvariants(
        { totalVacancies: 8, filledVacancies: 4 },
        { totalVacancies: 10, filledVacancies: 4 },
      ),
    ).toThrow(/silently reduced/);
  });

  it('never publishes a job with no remaining seats', () => {
    expect(() =>
      assertPublishable({ totalVacancies: 5, filledVacancies: 5, status: 'OPEN' }),
    ).toThrow(/no remaining vacancies/);
    expect(() => assertPublishable({ totalVacancies: 5, filledVacancies: 4, status: 'OPEN' })).not.toThrow();
  });

  it('moves a job to FILLED when the last seat is taken and back to OPEN when one frees up', () => {
    expect(statusAfterFillChange('OPEN', { totalVacancies: 3, filledVacancies: 3 })).toBe('FILLED');
    expect(statusAfterFillChange('FILLED', { totalVacancies: 3, filledVacancies: 2 })).toBe('OPEN');
    expect(statusAfterFillChange('CLOSED', { totalVacancies: 3, filledVacancies: 3 })).toBe('CLOSED');
  });
});
