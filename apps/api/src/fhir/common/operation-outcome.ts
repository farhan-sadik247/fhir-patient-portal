import type {
  OperationOutcome,
  OperationOutcomeIssue,
} from '@medplum/fhirtypes';

type IssueCode = OperationOutcomeIssue['code'];

// HTTP status → FHIR issue type. https://hl7.org/fhir/R4/valueset-issue-type.html
// The list is in docs/FHIR_GUIDE.md ("OperationOutcome").
const ISSUE_CODE_BY_STATUS: Record<number, IssueCode> = {
  400: 'invalid',
  401: 'login',
  403: 'forbidden',
  404: 'not-found',
  409: 'conflict',
};

/** Picks the FHIR issue code for an HTTP status: 5xx → `exception`, unlisted 4xx → `processing`. */
export function issueCodeForStatus(status: number): IssueCode {
  if (status >= 500) {
    return 'exception';
  }
  return ISSUE_CODE_BY_STATUS[status] ?? 'processing';
}

/**
 * Builds an OperationOutcome with one issue per message.
 * See https://hl7.org/fhir/R4/operationoutcome.html
 *
 * Several messages happen with validation: "name is required", "gender must be ...".
 * FHIR requires at least one issue (1..*), so an empty list still gives one.
 */
export function buildOperationOutcome(
  status: number,
  messages: string[],
): OperationOutcome {
  const code = issueCodeForStatus(status);
  const texts = messages.length > 0 ? messages : ['An error occurred'];
  return {
    resourceType: 'OperationOutcome',
    issue: texts.map((diagnostics) => ({
      severity: 'error',
      code,
      diagnostics,
    })),
  };
}
