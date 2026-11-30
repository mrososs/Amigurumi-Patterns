import { useI18n } from 'vue-i18n';
import { isApiClientError, type ApiClientError } from '@amigurumi/api-client';

/** Turns any thrown value into a translated message. Screens never show server text. */
export function useErrorText() {
  const { t } = useI18n();
  return (error: unknown): string => {
    if (isApiClientError(error)) return t(error.messageKey);
    return t('errors.unknown');
  };
}

/** True when a call failed with one of the given API error codes. */
export function hasErrorCode(error: unknown, ...codes: ApiClientError['code'][]): boolean {
  return isApiClientError(error) && codes.includes(error.code);
}

/** First server message for a form field, if the API reported one. */
export function fieldIssue(error: unknown, path: string): string | undefined {
  return isApiClientError(error) ? error.issueFor(path) : undefined;
}
