import { CandidateStage } from '@prisma/client';
import { canMoveStage, STAGE_TRANSITIONS } from './recruitment.service';

describe('candidate stage workflow', () => {
  it('moves a new candidate to screening, rejection or withdrawal only', () => {
    expect(canMoveStage(CandidateStage.NEW, CandidateStage.SCREENING)).toBe(true);
    expect(canMoveStage(CandidateStage.NEW, CandidateStage.OFFER)).toBe(false);
    expect(canMoveStage(CandidateStage.NEW, CandidateStage.COMPLETED)).toBe(false);
  });

  it('requires documentation before employer review and processing before completion', () => {
    expect(canMoveStage(CandidateStage.SCREENING, CandidateStage.EMPLOYER_REVIEW)).toBe(false);
    expect(canMoveStage(CandidateStage.SCREENING, CandidateStage.DOCUMENTATION)).toBe(true);
    expect(canMoveStage(CandidateStage.PROCESSING, CandidateStage.COMPLETED)).toBe(true);
    expect(canMoveStage(CandidateStage.OFFER, CandidateStage.COMPLETED)).toBe(false);
  });

  it('lets a rejected or withdrawn candidate start again from NEW', () => {
    expect(canMoveStage(CandidateStage.REJECTED, CandidateStage.NEW)).toBe(true);
    expect(canMoveStage(CandidateStage.WITHDRAWN, CandidateStage.NEW)).toBe(true);
  });

  it('keeps a completed candidate terminal', () => {
    expect(STAGE_TRANSITIONS[CandidateStage.COMPLETED]).toEqual([]);
  });

  it('lets a candidate on hold return to a working stage but not jump to completed', () => {
    expect(canMoveStage(CandidateStage.ON_HOLD, CandidateStage.INTERVIEW)).toBe(true);
    expect(canMoveStage(CandidateStage.ON_HOLD, CandidateStage.COMPLETED)).toBe(false);
  });
});
