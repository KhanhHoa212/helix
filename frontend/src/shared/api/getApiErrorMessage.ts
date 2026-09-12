import axios from 'axios'

export function getApiErrorMessage(error: unknown, fallback: string): string {
  if (!axios.isAxiosError<{ message?: string; errors?: Record<string, string[]> }>(error)) return fallback
  const fieldError = Object.values(error.response?.data?.errors ?? {}).flat()[0]
  return fieldError ?? error.response?.data?.message ?? fallback
}
