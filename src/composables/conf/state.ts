import type { FormData } from '@/types/formData'
import deepmerge, { jsonClone } from '@/utils/deepmerge'

import { defaultFormData } from './info'

export function createDefaultFormData(): FormData {
  return jsonClone(defaultFormData)
}

export function mergeFormData(target: FormData, source: Partial<FormData>): FormData {
  return deepmerge(target, jsonClone(source), { clone: false })
}

export function replaceFormData(target: FormData, source: FormData): void {
  for (const key of Object.keys(target)) {
    if (!(key in source)) delete target[key as keyof FormData]
  }
  Object.assign(target, jsonClone(source))
}

export function resetFormData(target: FormData): void {
  replaceFormData(target, createDefaultFormData())
}
