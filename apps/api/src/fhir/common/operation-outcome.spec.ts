import {
  buildOperationOutcome,
  issueCodeForStatus,
} from './operation-outcome.js';

describe('issueCodeForStatus', () => {
  it.each([
    [400, 'invalid'],
    [401, 'login'],
    [403, 'forbidden'],
    [404, 'not-found'],
    [409, 'conflict'],
    [422, 'processing'], // a 4xx we did not list
    [500, 'exception'],
    [503, 'exception'],
  ])('maps %i to %s', (status, code) => {
    expect(issueCodeForStatus(status)).toBe(code);
  });
});

describe('buildOperationOutcome', () => {
  it('builds one error issue with the matching code', () => {
    expect(buildOperationOutcome(404, ['Patient/abc not found'])).toEqual({
      resourceType: 'OperationOutcome',
      issue: [
        {
          severity: 'error',
          code: 'not-found',
          diagnostics: 'Patient/abc not found',
        },
      ],
    });
  });

  it('builds one issue per message (e.g. several validation errors)', () => {
    const outcome = buildOperationOutcome(400, [
      'name is required',
      'gender must be one of male, female, other, unknown',
    ]);

    expect(outcome.issue).toHaveLength(2);
    expect(outcome.issue.map((issue) => issue.code)).toEqual([
      'invalid',
      'invalid',
    ]);
    expect(outcome.issue[1].diagnostics).toBe(
      'gender must be one of male, female, other, unknown',
    );
  });

  it('still has one issue when there are no messages (FHIR requires 1..*)', () => {
    const outcome = buildOperationOutcome(500, []);

    expect(outcome.issue).toEqual([
      {
        severity: 'error',
        code: 'exception',
        diagnostics: 'An error occurred',
      },
    ]);
  });
});
