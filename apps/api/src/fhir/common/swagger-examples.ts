import type {
  OperationOutcome,
  OperationOutcomeIssue,
} from '@medplum/fhirtypes';

/** Swagger helpers shared by every FHIR controller. */

/** One issue per message, like the real FhirExceptionFilter. */
export function outcomeExample(
  code: OperationOutcomeIssue['code'],
  ...messages: string[]
): OperationOutcome {
  return {
    resourceType: 'OperationOutcome',
    issue: messages.map((diagnostics) => ({
      severity: 'error',
      code,
      diagnostics,
    })),
  };
}

export const unauthorizedExample = outcomeExample('login', 'Unauthorized');

export const forbiddenExample = outcomeExample(
  'forbidden',
  'Your role is not allowed to do this',
);

/**
 * OpenAPI `content` for a FHIR JSON response:
 * `{ 'application/fhir+json': { example } }`. Keeps the decorators short.
 */
export function fhirJson(example: object) {
  return { 'application/fhir+json': { schema: { type: 'object' }, example } };
}
