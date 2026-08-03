const BOSS_JOB_ROUTES = new Set(['/web/geek/jobs', '/web/geek/job-recommend'])

export function isBossJobRoute(path: string): boolean {
  return BOSS_JOB_ROUTES.has(path)
}

export class MountCoordinator {
  private pending: Promise<void> | null = null

  run(mount: () => Promise<void>): Promise<void> {
    if (this.pending) return this.pending

    const pending = Promise.resolve().then(mount)
    this.pending = pending
    const clear = () => {
      if (this.pending === pending) this.pending = null
    }
    void pending.then(clear, clear)
    return pending
  }
}
