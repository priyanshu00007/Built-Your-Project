import { SYSTEM_ENGINES } from './engines-system.js'
import { DSA_ENGINES } from './engines-dsa.js'
import { AI_ENGINES } from './engines-ai.js'
import { EXTRA_ENGINES } from './engines-extra.js'
import { JOB_ENGINES } from './engines-jobs.js'

export const ENGINES = { ...SYSTEM_ENGINES, ...DSA_ENGINES, ...AI_ENGINES, ...EXTRA_ENGINES, ...JOB_ENGINES }

export function engineFor(key) {
  return ENGINES[key] || Object.values(ENGINES)[0]
}
