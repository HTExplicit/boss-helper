export type ValidationScope = 'screening' | 'delivery' | 'message'

export interface ValidationIssue {
  scope: ValidationScope
  field: string
  message: string
  ruleId?: string
}
