/**
 * Vacancy rules, in one place so every caller (API, import, sync) obeys the same arithmetic.
 * Remaining is always derived — it is never stored, so it can never drift from total − filled.
 */

export class VacancyRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VacancyRuleError';
  }
}

export interface VacancyState {
  totalVacancies: number;
  filledVacancies: number;
}

export function remainingVacancies(state: VacancyState): number {
  return Math.max(0, state.totalVacancies - state.filledVacancies);
}

export function assertVacancyInvariants(next: VacancyState, previous?: VacancyState): void {
  if (!Number.isInteger(next.totalVacancies) || next.totalVacancies < 0) {
    throw new VacancyRuleError('Total vacancies must be a whole number of zero or more.');
  }
  if (!Number.isInteger(next.filledVacancies) || next.filledVacancies < 0) {
    throw new VacancyRuleError('Filled vacancies must be a whole number of zero or more.');
  }
  if (next.filledVacancies > next.totalVacancies) {
    throw new VacancyRuleError('Filled vacancies cannot be greater than total vacancies.');
  }
  if (previous && next.totalVacancies < previous.filledVacancies) {
    throw new VacancyRuleError(
      'Total vacancies cannot be reduced below the number already filled. Adjust filled vacancies first.',
    );
  }
  if (previous && next.totalVacancies < previous.totalVacancies && next.filledVacancies === previous.filledVacancies) {
    throw new VacancyRuleError(
      'Total vacancies cannot be silently reduced. Lower filled vacancies in the same change or record a reason.',
    );
  }
}

/** A job with no remaining seats can never be published as open. */
export function assertPublishable(state: VacancyState & { status?: string }): void {
  if (state.status === 'OPEN' && remainingVacancies(state) === 0) {
    throw new VacancyRuleError('This job has no remaining vacancies, so it cannot be published as open.');
  }
}

/** After filling, a job that has run out of seats is marked FILLED instead of staying OPEN. */
export function statusAfterFillChange(currentStatus: string, state: VacancyState): string {
  if (remainingVacancies(state) === 0 && (currentStatus === 'OPEN' || currentStatus === 'ON_HOLD')) return 'FILLED';
  if (remainingVacancies(state) > 0 && currentStatus === 'FILLED') return 'OPEN';
  return currentStatus;
}
