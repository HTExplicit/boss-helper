export type JobResultDisplayValue =
  | {
      reason?: string
      msg?: string
    }
  | null
  | undefined

export function getJobResultDisplayMessage(result: JobResultDisplayValue): string {
  return result?.reason || result?.msg || '无内容'
}
