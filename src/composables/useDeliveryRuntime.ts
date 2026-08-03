import { computed, ref, watch, type Ref } from 'vue'

import type { JobData } from '@/composables/useHelper'
import type { useSettings } from '@/composables/useSettings'
import {
  DeliverySession,
  deliverJobOnce,
  type DeliveryFailureKind,
  type DeliveryPhase,
  type DeliverySessionSnapshot,
} from '@/domain/delivery'
import {
  clearReviewResolution,
  enabledFilterRuleIds,
  effectiveFilterResult,
  effectiveScreeningStatistics,
  isDeliverySelected,
  isScreeningSnapshotCurrent,
  resolveReview as resolveReviewDecision,
  screenAdvancedJobs,
  screenBasicJobs,
  ScreeningCancelledError,
  ScreeningSourceBlockedError,
  selectedDeliveryJobKeys,
  setDeliverySelected,
  unresolvedReviewJobKeys,
  type AdvancedScreeningOptions,
  type FilterDecision,
  type FilterResult,
  type ReviewResolution,
  type ScreeningJob,
  type ScreeningJobDetails,
  type ScreeningProgress,
  type ScreeningSnapshot,
} from '@/domain/filtering'
import type { SettingsStorage } from '@/domain/settings'

type SettingsStore = ReturnType<typeof useSettings>
export type SourceState = 'unsupported' | 'loading' | 'ready' | 'empty' | 'error'

export interface DeliveryRuntimeAdapter {
  accountId(): string
  deliveredToday?(): number
  jobs: Ref<JobData[]>
  storage: SettingsStorage
  settingsStore: SettingsStore
  sourceState?: Ref<SourceState>
  loadDetails(job: JobData): Promise<ScreeningJobDetails>
  loadNextPage?(waitSeconds: number): Promise<boolean>
  postDelivery(job: JobData): Promise<{ code?: number }>
  classifyError(error: unknown): DeliveryFailureKind
  evaluateMap?: AdvancedScreeningOptions['evaluateMap']
  evaluateAi?: AdvancedScreeningOptions['evaluateAi']
  onStart?(job: JobData): Promise<void> | void
  onSuccess?(job: JobData): Promise<void> | void
  onFailure?(job: JobData, error: unknown): Promise<void> | void
  onPhaseChange?(phase: DeliveryPhase, snapshot: DeliverySessionSnapshot): Promise<void> | void
}

function delay(seconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, seconds) * 1000))
}

function toScreeningJob(job: JobData): ScreeningJob {
  return {
    key: job.key,
    jobId: job.jobId,
    brandId: job.brandId,
    bossId: job.bossId,
    contact: job.contact,
    jobName: job.jobName,
    companyName: job.brand.name,
    salary: job.salary,
    companySize: job.brand.scale,
    experience: job.experienceName,
    education: job.degreeName,
    industry: job.brand.industry,
    financingStage: job.brand.stageName ?? '',
    skills: job.skills,
    benefits: job.welfareList ?? [],
    recruiterOnline: job.boss.isOnline ?? false,
    recruiterTitle: job.boss.title,
    isHeadhunter: job.boss.isHeadhunter ?? false,
    coordinates: job.addressCoords,
  }
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

class ScreeningInvalidatedError extends Error {
  constructor() {
    super('筛选期间岗位或配置已变化，结果已失效')
  }
}

export class DeliveryRuntime {
  readonly phase = ref<DeliveryPhase>('idle')
  readonly screening = ref<ScreeningSnapshot | null>(null)
  readonly sessionSnapshot = ref<DeliverySessionSnapshot | null>(null)
  readonly confirmationOpen = ref(false)
  readonly error = ref<string | null>(null)
  readonly running = ref(false)
  readonly screeningProgress = ref<ScreeningProgress | null>(null)

  private session: DeliverySession | null = null
  private countdownTimer: ReturnType<typeof setInterval> | null = null
  private restoredAccountId: string | null = null
  private lastSessionPhase: DeliveryPhase | null = null
  private deliveryRequestInFlight = false
  private pendingPauseReason: string | null = null
  private pendingTerminationReason: string | null = null
  private continuationCancelled = false
  private continuationInvalidated = false
  private clearRequested = false
  private persistenceGeneration = 0
  private screeningOperationGeneration = 0
  private screeningCancellationRequested = false
  private screeningPersistence: Promise<void> = Promise.resolve()
  private sessionPersistence: Promise<void> = Promise.resolve()

  readonly screeningStale = computed(() => {
    const snapshot = this.screening.value
    return (
      snapshot != null &&
      !isScreeningSnapshotCurrent(
        snapshot,
        this.adapter.accountId(),
        this.adapter.settingsStore.settings,
        this.jobs(),
      )
    )
  })

  readonly counts = computed(() => {
    const statistics = this.screening.value
      ? effectiveScreeningStatistics(this.screening.value)
      : { pass: 0, exclude: 0, review: 0, error: 0 }
    return {
      passed: statistics.pass,
      excluded: statistics.exclude,
      review: statistics.review,
      screeningErrors: statistics.error,
      selected: this.screening.value ? selectedDeliveryJobKeys(this.screening.value).length : 0,
      succeeded: this.sessionSnapshot.value?.successCount ?? 0,
      failed: this.sessionSnapshot.value?.failureCount ?? 0,
    }
  })

  readonly remainingDeliveryAllowance = computed(() =>
    Math.max(
      0,
      Math.trunc(
        this.adapter.settingsStore.settings.delivery.limit - (this.adapter.deliveredToday?.() ?? 0),
      ),
    ),
  )

  readonly selectedJobKeys = computed(() =>
    this.screening.value ? selectedDeliveryJobKeys(this.screening.value) : [],
  )

  readonly canEditSelection = computed(() => {
    const snapshot = this.screening.value
    return (
      snapshot?.stage === 'advanced' &&
      snapshot.configurationErrors.length === 0 &&
      !this.screeningStale.value &&
      ['ready', 'reviewing'].includes(this.phase.value)
    )
  })

  readonly visibleJobs = computed(() => {
    const snapshot = this.screening.value
    if (
      !snapshot ||
      snapshot.configurationErrors.length > 0 ||
      this.adapter.settingsStore.settings.filter.showExcluded
    ) {
      return this.adapter.jobs.value
    }
    return this.adapter.jobs.value.filter(
      (job) => effectiveFilterResult(snapshot, job.key) === 'pass',
    )
  })

  readonly canStartScreening = computed(
    () =>
      this.adapter.settingsStore.canScreen.value &&
      (this.adapter.sourceState?.value ?? 'ready') === 'ready' &&
      this.adapter.jobs.value.length > 0 &&
      !['screening', 'confirming', 'countdown', 'delivering'].includes(this.phase.value),
  )

  readonly canStartDelivery = computed(() => {
    const snapshot = this.screening.value
    const statistics = snapshot ? effectiveScreeningStatistics(snapshot) : null
    return (
      snapshot != null &&
      snapshot.stage === 'advanced' &&
      statistics != null &&
      this.selectedJobKeys.value.length > 0 &&
      snapshot.configurationErrors.length === 0 &&
      (this.adapter.settingsStore.deliveryValidationErrors?.value.length ?? 0) === 0 &&
      this.remainingDeliveryAllowance.value > 0 &&
      !this.screeningStale.value &&
      this.phase.value === 'ready'
    )
  })

  constructor(private readonly adapter: DeliveryRuntimeAdapter) {
    watch(
      () => this.adapter.settingsStore.settings.revision,
      () => {
        if (!this.adapter.settingsStore.initialized.value) return
        if (this.screening.value && Object.keys(this.screening.value.reviewOverrides).length > 0) {
          this.screening.value.reviewOverrides = {}
          void this.persistScreening()
        }
        this.screeningOperationGeneration += 1
        if (this.phase.value === 'screening') {
          if (this.session) this.invalidateContinuation()
          return
        }
        if (this.phase.value === 'delivering' || this.phase.value === 'countdown') {
          this.pauseForInvalidation()
        }
      },
    )
  }

  jobsForResult(result: FilterResult | 'all'): JobData[] {
    const snapshot = this.screening.value
    if (result === 'all') return this.adapter.jobs.value
    if (!snapshot) return []
    return this.adapter.jobs.value.filter(
      (job) => effectiveFilterResult(snapshot, job.key) === result,
    )
  }

  async resolveReview(jobKey: string, resolution: ReviewResolution): Promise<void> {
    const snapshot = this.screening.value
    if (!snapshot) throw new Error('当前没有可复核的筛选结果')
    if (this.screeningStale.value) throw new Error('筛选结果已失效，请重新筛选')
    resolveReviewDecision(snapshot, jobKey, resolution)
    await this.persistScreening()
  }

  async clearReview(jobKey: string): Promise<void> {
    const snapshot = this.screening.value
    if (!snapshot) return
    clearReviewResolution(snapshot, jobKey)
    await this.persistScreening()
  }

  decisionFor(jobKey: string): FilterDecision | null {
    const decisions = this.screening.value?.decisions[jobKey] ?? []
    const active = new Set(enabledFilterRuleIds(this.adapter.settingsStore.settings))
    return (
      [...decisions].reverse().find((item) => item.result !== 'pass') ??
      decisions.find((item) => active.has(item.ruleId)) ??
      null
    )
  }

  decisionsFor(jobKey: string): FilterDecision[] {
    return this.screening.value?.decisions[jobKey] ?? []
  }

  isJobSelected(jobKey: string): boolean {
    return this.screening.value ? isDeliverySelected(this.screening.value, jobKey) : false
  }

  async setJobSelected(jobKey: string, selected: boolean): Promise<void> {
    const snapshot = this.screening.value
    if (!snapshot) throw new Error('当前没有可编辑的筛选结果')
    if (!this.canEditSelection.value) throw new Error('当前任务阶段不能修改投递队列')
    setDeliverySelected(snapshot, jobKey, selected)
    await this.persistScreening()
  }

  async setJobsSelected(jobKeys: string[], selected: boolean): Promise<void> {
    const snapshot = this.screening.value
    if (!snapshot) throw new Error('当前没有可编辑的筛选结果')
    if (!this.canEditSelection.value) throw new Error('当前任务阶段不能修改投递队列')
    for (const jobKey of jobKeys) {
      if (effectiveFilterResult(snapshot, jobKey) === 'pass') {
        setDeliverySelected(snapshot, jobKey, selected)
      }
    }
    await this.persistScreening()
  }

  async handleJobsChanged(): Promise<void> {
    await this.adapter.settingsStore.init()
    const accountId = this.adapter.accountId()
    if (this.restoredAccountId !== accountId) {
      if (this.deliveryRequestInFlight) {
        this.pendingTerminationReason = '账号已切换，旧账号任务已终止'
        this.continuationCancelled = true
        this.screeningOperationGeneration += 1
        return
      }
      await this.switchAccount(accountId)
    }
    this.screeningOperationGeneration += 1
    if (this.phase.value === 'delivering' || this.phase.value === 'countdown') {
      this.pauseForInvalidation()
    }
  }

  private async switchAccount(accountId: string): Promise<void> {
    await Promise.all([this.screeningPersistence, this.sessionPersistence])
    this.clearCountdown()
    this.persistenceGeneration += 1
    this.screeningOperationGeneration += 1
    this.screeningCancellationRequested = false
    this.continuationCancelled = true
    this.continuationInvalidated = false
    this.pendingPauseReason = null
    this.pendingTerminationReason = null
    this.session = null
    this.screening.value = null
    this.sessionSnapshot.value = null
    this.confirmationOpen.value = false
    this.phase.value = 'idle'
    this.error.value = null
    this.lastSessionPhase = null
    this.restoredAccountId = accountId
    await this.restore(accountId)
  }

  async refreshBasic(): Promise<ScreeningSnapshot> {
    await this.adapter.settingsStore.init()
    const accountId = this.adapter.accountId()
    const [companies, hrs] = await Promise.all([
      this.adapter.storage.get<Record<string, string[]>>('local:boss-helper:dedupe:company:v2'),
      this.adapter.storage.get<Record<string, string[]>>('local:boss-helper:dedupe:hr:v2'),
    ])
    const jobs = this.jobs()
    const basic = screenBasicJobs(accountId, this.adapter.settingsStore.settings, jobs, {
      deliveredBrandIds: new Set(companies?.[accountId] ?? []),
      deliveredBossIds: new Set(hrs?.[accountId] ?? []),
    })

    return basic
  }

  async preScreen(): Promise<void> {
    if (['screening', 'confirming', 'countdown', 'delivering'].includes(this.phase.value)) {
      throw new Error('当前任务阶段不能重新筛选')
    }
    await this.adapter.settingsStore.init()
    await this.adapter.settingsStore.flush?.()
    if (this.adapter.settingsStore.saveState?.status === 'error') {
      throw new Error(`配置保存失败：${this.adapter.settingsStore.saveState.error ?? '请重试'}`)
    }
    const validationIssue = (this.adapter.settingsStore.screeningValidationErrors?.value[0] ??
      this.adapter.settingsStore.filterValidationErrors?.value[0]) as
      | { message?: string; reason?: string }
      | undefined
    if (validationIssue) {
      this.phase.value = 'error'
      this.error.value = validationIssue.message ?? validationIssue.reason ?? '筛选配置无效'
      return
    }
    if ((this.adapter.sourceState?.value ?? 'ready') !== 'ready') {
      throw new Error('当前岗位来源尚未就绪')
    }
    if (this.adapter.jobs.value.length === 0) {
      throw new Error('当前页面没有可筛选的岗位')
    }
    if (!this.canStartScreening.value) {
      throw new Error('当前任务阶段不能开始筛选')
    }
    this.phase.value = 'screening'
    this.error.value = null
    this.screeningCancellationRequested = false
    const operationGeneration = this.screeningOperationGeneration
    try {
      const advanced = await this.screenCurrentPage(operationGeneration)
      this.phase.value = advanced.configurationErrors.length > 0 ? 'error' : 'ready'
      this.error.value =
        advanced.configurationErrors.length > 0 ? '预筛选存在错误，请检查筛选配置' : null
    } catch (caught) {
      if (
        caught instanceof ScreeningCancelledError ||
        (caught instanceof ScreeningInvalidatedError && this.screeningCancellationRequested)
      ) {
        this.phase.value =
          this.screening.value?.stage === 'advanced' && !this.screeningStale.value
            ? 'ready'
            : 'idle'
        this.error.value = null
        return
      }
      if (caught instanceof ScreeningInvalidatedError) {
        if (this.isCacheCleared()) return
        this.phase.value = 'error'
        this.error.value = caught.message
        return
      }
      if (caught instanceof ScreeningSourceBlockedError) {
        this.phase.value = 'error'
        this.error.value = caught.message
        return
      }
      throw caught
    } finally {
      this.screeningProgress.value = null
      this.screeningCancellationRequested = false
    }
  }

  cancelScreening(): void {
    if (this.phase.value !== 'screening') return
    this.screeningCancellationRequested = true
    this.continuationCancelled = true
    this.screeningOperationGeneration += 1
    if (this.screeningProgress.value) {
      this.screeningProgress.value = { ...this.screeningProgress.value, cancelling: true }
    }
  }

  private async screenCurrentPage(operationGeneration: number): Promise<ScreeningSnapshot> {
    this.screeningProgress.value = {
      stage: 'basic',
      total: this.adapter.jobs.value.length,
      completed: 0,
      cancelling: false,
    }
    const basic = await this.refreshBasic()
    const jobs = this.jobs()
    this.screeningProgress.value = {
      stage: 'basic',
      total: jobs.length,
      completed: jobs.length,
      cancelling: false,
    }
    const byKey = new Map(this.adapter.jobs.value.map((job) => [job.key, job]))
    const advanced = await screenAdvancedJobs(basic, this.adapter.settingsStore.settings, jobs, {
      loadDetails: async (job) => {
        const source = byKey.get(job.key)
        if (!source) throw new Error('岗位已从当前列表移除')
        return this.adapter.loadDetails(source)
      },
      evaluateMap: this.adapter.evaluateMap,
      evaluateAi: this.adapter.evaluateAi,
      onProgress: (progress) => {
        if (operationGeneration === this.screeningOperationGeneration) {
          this.screeningProgress.value = progress
        }
      },
      shouldCancel: () => this.screeningCancellationRequested || this.clearRequested,
    })
    if (
      operationGeneration !== this.screeningOperationGeneration ||
      this.clearRequested ||
      !isScreeningSnapshotCurrent(
        advanced,
        this.adapter.accountId(),
        this.adapter.settingsStore.settings,
        this.jobs(),
      )
    ) {
      throw new ScreeningInvalidatedError()
    }
    const previousScreening = this.screening.value
    this.screening.value = advanced
    await this.persistScreening(operationGeneration)
    if (operationGeneration !== this.screeningOperationGeneration || this.clearRequested) {
      this.screening.value = previousScreening
      if (!this.clearRequested) {
        if (previousScreening) {
          await this.adapter.storage.set(this.screeningKey(), clone(previousScreening))
        } else {
          await this.adapter.storage.remove(this.screeningKey())
        }
      }
      throw new ScreeningInvalidatedError()
    }
    return advanced
  }

  requestDelivery(): void {
    const validationIssue = this.adapter.settingsStore.deliveryValidationErrors?.value[0]
    if (validationIssue) throw new Error(validationIssue.message)
    if (!this.canStartDelivery.value || !this.screening.value) {
      throw new Error('当前没有可用且未失效的预筛选结果')
    }
    this.session = DeliverySession.create(
      this.screening.value,
      this.adapter.settingsStore.settings.delivery.maxConsecutiveFailures,
      this.remainingDeliveryAllowance.value,
    )
    this.continuationCancelled = false
    this.continuationInvalidated = false
    this.session.requestConfirmation()
    this.confirmationOpen.value = true
    this.syncSession()
  }

  cancelConfirmation(): void {
    this.session?.cancelConfirmation()
    this.confirmationOpen.value = false
    this.syncSession()
  }

  confirmDelivery(): void {
    if (!this.session) throw new Error('投递会话不存在')
    if (!this.isSessionScreeningCurrent()) {
      throw new Error('筛选结果已失效，请重新预筛选后开始新的投递任务')
    }
    this.confirmationOpen.value = false
    this.session.confirm(this.adapter.settingsStore.settings.delivery.countdownSeconds)
    this.syncSession()
    if (this.phase.value === 'countdown') {
      this.startCountdown()
    } else {
      void this.runLoop()
    }
  }

  cancelCountdown(): void {
    if (!this.session) return
    this.clearCountdown()
    this.session.cancelCountdown()
    this.syncSession()
  }

  pause(): void {
    if (!this.session) return
    this.clearCountdown()
    if (this.deliveryRequestInFlight) {
      this.pendingPauseReason = '用户暂停'
      return
    }
    this.session.pause('用户暂停')
    this.syncSession()
  }

  resume(): void {
    if (!this.session) return
    if (!this.isSessionScreeningCurrent()) {
      throw new Error('筛选结果已失效，请重新预筛选后开始新的投递任务')
    }
    this.session.resume()
    this.syncSession()
    void this.runLoop()
  }

  terminate(): void {
    this.clearCountdown()
    if (!this.session) return
    this.continuationCancelled = true
    if (this.deliveryRequestInFlight) {
      this.pendingTerminationReason = '用户终止'
      return
    }
    this.session.terminate()
    this.syncSession()
  }

  async continueAfterReview(): Promise<void> {
    if (!this.session || !this.screening.value || this.phase.value !== 'reviewing') {
      throw new Error('当前任务不在等待复核阶段')
    }
    if (!this.isSessionScreeningCurrent()) {
      throw new Error('筛选结果已失效，请重新预筛选后开始新的投递任务')
    }
    if (this.hasUnresolvedReviews()) {
      throw new Error('请先处理全部待复核岗位')
    }

    const added = this.session.continueWith(
      this.screening.value,
      this.remainingDeliveryAllowance.value,
    )
    this.syncSession({ deferCompletion: added === 0 && this.canContinueToNextPage() })
    await this.runLoop()
  }

  async clearCachedState(): Promise<void> {
    this.clearRequested = true
    this.continuationCancelled = true
    this.pendingPauseReason = null
    this.pendingTerminationReason = '筛选与任务缓存已清理'
    this.clearCountdown()
    this.persistenceGeneration += 1
    this.screeningOperationGeneration += 1
    await this.removeCachedState()
    if (!this.running.value && !this.deliveryRequestInFlight) {
      await this.finishClearingCachedState()
    }
  }

  private async removeCachedState(): Promise<void> {
    await Promise.all([
      this.adapter.storage.remove(this.screeningKey()),
      this.adapter.storage.remove(this.sessionKey()),
      ...this.legacyCacheKeys().map((key) => this.adapter.storage.remove(key)),
    ])
  }

  private async finishClearingCachedState(): Promise<void> {
    this.persistenceGeneration += 1
    this.session = null
    this.screening.value = null
    this.sessionSnapshot.value = null
    this.confirmationOpen.value = false
    this.phase.value = 'idle'
    this.error.value = null
    this.pendingPauseReason = null
    this.pendingTerminationReason = null
    this.continuationInvalidated = false
    await this.removeCachedState()
    this.clearRequested = false
  }

  private pauseForInvalidation(): void {
    this.clearCountdown()
    if (!this.session) return
    if (this.session.snapshot.phase === 'completed') {
      if (this.canContinueToNextPage()) this.invalidateContinuation()
      return
    }
    if (this.deliveryRequestInFlight) {
      this.pendingPauseReason = '配置已变化，旧筛选结果已失效'
      return
    }
    this.session.pause('配置已变化，旧筛选结果已失效')
    this.syncSession()
  }

  private isSessionScreeningCurrent(): boolean {
    if (!this.session || !this.screening.value || this.screening.value.stage !== 'advanced') {
      return false
    }
    return (
      this.session.snapshot.screeningFingerprint ===
        `${this.screening.value.configFingerprint}:${this.screening.value.jobFingerprint}` &&
      isScreeningSnapshotCurrent(
        this.screening.value,
        this.adapter.accountId(),
        this.adapter.settingsStore.settings,
        this.jobs(),
      )
    )
  }

  private applyPendingControl(): void {
    if (!this.session) return
    const terminationReason = this.pendingTerminationReason
    const pauseReason = this.pendingPauseReason
    this.pendingTerminationReason = null
    this.pendingPauseReason = null

    if (terminationReason) {
      this.session.terminate(terminationReason)
    } else if (pauseReason) {
      if (this.session.snapshot.phase === 'delivering') {
        this.session.pause(pauseReason)
      } else if (this.session.snapshot.phase === 'completed' && this.canContinueToNextPage()) {
        this.invalidateContinuation()
      }
    }
  }

  private invalidateContinuation(): void {
    this.continuationCancelled = true
    this.continuationInvalidated = true
  }

  private jobs(): ScreeningJob[] {
    return this.adapter.jobs.value.map(toScreeningJob)
  }

  private isCacheCleared(): boolean {
    return this.screening.value == null && this.phase.value === 'idle'
  }

  private canContinueToNextPage(): boolean {
    return (
      this.adapter.loadNextPage != null &&
      !this.continuationCancelled &&
      this.remainingDeliveryAllowance.value > 0
    )
  }

  private shouldDeferCompletion(): boolean {
    return (
      this.continuationInvalidated || this.hasUnresolvedReviews() || this.canContinueToNextPage()
    )
  }

  private hasUnresolvedReviews(): boolean {
    return this.screening.value != null && unresolvedReviewJobKeys(this.screening.value).length > 0
  }

  private async continueToNextPage(): Promise<'continued' | 'reviewing' | 'finished' | 'error'> {
    if (this.continuationInvalidated) return this.failInvalidatedContinuation()
    if (!this.session || !this.canContinueToNextPage() || !this.adapter.loadNextPage) {
      return 'finished'
    }

    while (this.session.snapshot.phase === 'completed' && this.canContinueToNextPage()) {
      this.phase.value = 'screening'
      this.error.value = null
      let hasMore: boolean
      try {
        hasMore = await this.adapter.loadNextPage(
          this.adapter.settingsStore.settings.delivery.pageWaitSeconds,
        )
      } catch (caught) {
        this.phase.value = 'error'
        this.error.value = `加载下一页失败：${caught instanceof Error ? caught.message : String(caught)}`
        return 'error'
      }
      if (this.clearRequested) {
        await this.finishClearingCachedState()
        return 'finished'
      }
      if (this.continuationInvalidated) return this.failInvalidatedContinuation()
      if (!hasMore || this.continuationCancelled) return 'finished'

      let advanced: ScreeningSnapshot
      try {
        advanced = await this.screenCurrentPage(this.screeningOperationGeneration)
      } catch (caught) {
        if (this.clearRequested) {
          await this.finishClearingCachedState()
          return 'finished'
        }
        if (
          caught instanceof ScreeningCancelledError ||
          (caught instanceof ScreeningInvalidatedError && this.screeningCancellationRequested)
        ) {
          this.screeningCancellationRequested = false
          this.screeningProgress.value = null
          this.continuationCancelled = true
          this.syncSession()
          return 'finished'
        }
        this.continuationCancelled = true
        this.phase.value = 'error'
        this.error.value =
          caught instanceof ScreeningInvalidatedError
            ? caught.message
            : `下一页预筛选失败：${caught instanceof Error ? caught.message : String(caught)}`
        return 'error'
      } finally {
        this.screeningProgress.value = null
      }
      if (this.clearRequested) {
        await this.finishClearingCachedState()
        return 'finished'
      }
      if (advanced.configurationErrors.length > 0) {
        this.phase.value = 'error'
        this.error.value = '下一页预筛选存在错误，任务已停止'
        return 'error'
      }
      const added = this.session.continueWith(advanced, this.remainingDeliveryAllowance.value)
      if (added > 0) {
        this.syncSession()
        return 'continued'
      }
      if (this.hasUnresolvedReviews()) {
        this.session.waitForReview()
        this.syncSession()
        return 'reviewing'
      }
    }
    return 'finished'
  }

  private failInvalidatedContinuation(): 'error' {
    this.phase.value = 'error'
    this.error.value = new ScreeningInvalidatedError().message
    return 'error'
  }

  private async runLoop(): Promise<void> {
    if (!this.session || this.running.value) return
    this.running.value = true
    try {
      while (this.session) {
        if (this.clearRequested) {
          await this.finishClearingCachedState()
          break
        }
        while (this.session?.snapshot.phase === 'delivering') {
          if (this.clearRequested) {
            await this.finishClearingCachedState()
            break
          }
          const key = this.session.snapshot.currentJobKey
          const job = this.adapter.jobs.value.find((item) => item.key === key)
          if (!job) {
            this.session.recordFailure('ordinary', '岗位已从当前列表移除')
            this.syncSession({ deferCompletion: this.shouldDeferCompletion() })
            continue
          }

          try {
            await this.adapter.onStart?.(job)
          } catch (caught) {
            if (this.clearRequested) {
              await this.finishClearingCachedState()
              break
            }
            if (this.session.snapshot.phase !== 'delivering') break
            const kind = this.adapter.classifyError(caught)
            const message = caught instanceof Error ? caught.message : String(caught)
            this.session.recordFailure(kind, message)
            this.syncSession({ deferCompletion: this.shouldDeferCompletion() })
            await this.adapter.onFailure?.(job, caught)
            continue
          }
          if (this.clearRequested) {
            await this.finishClearingCachedState()
            break
          }
          if (this.session.snapshot.phase !== 'delivering') break

          let deliveryError: unknown = null
          const requestAccountId = this.restoredAccountId ?? this.adapter.accountId()
          this.deliveryRequestInFlight = true
          try {
            await deliverJobOnce(job, requestAccountId, this.adapter.storage, () =>
              this.adapter.postDelivery(job),
            )
            this.session.recordSuccess()
          } catch (caught) {
            deliveryError = caught
            const kind = this.adapter.classifyError(caught)
            const message = caught instanceof Error ? caught.message : String(caught)
            this.session.recordFailure(kind, message)
          } finally {
            this.deliveryRequestInFlight = false
          }
          this.applyPendingControl()
          if (!this.clearRequested) {
            this.syncSession({ deferCompletion: this.shouldDeferCompletion() })
            await this.persistSession()
          }

          const currentAccountId = this.adapter.accountId()
          if (currentAccountId !== requestAccountId) {
            await this.switchAccount(currentAccountId)
            break
          }

          if (deliveryError == null) {
            await this.adapter.onSuccess?.(job)
          } else {
            await this.adapter.onFailure?.(job, deliveryError)
          }
          if (this.clearRequested) {
            await this.finishClearingCachedState()
            break
          }
          if (this.session?.snapshot.phase === 'delivering') {
            await delay(this.adapter.settingsStore.settings.delivery.intervalSeconds)
          }
        }

        if (!this.session || this.session.snapshot.phase !== 'completed') break
        if (this.hasUnresolvedReviews()) {
          this.session.waitForReview()
          this.syncSession()
          break
        }
        const continuation = await this.continueToNextPage()
        if (continuation === 'continued') continue
        if (continuation === 'reviewing') break
        if (continuation === 'finished') this.syncSession()
        break
      }
    } finally {
      this.running.value = false
    }
  }

  private startCountdown(): void {
    this.clearCountdown()
    this.countdownTimer = setInterval(() => {
      if (!this.session || this.session.snapshot.phase !== 'countdown') {
        this.clearCountdown()
        return
      }
      this.session.tickCountdown()
      this.syncSession()
      if (this.phase.value === 'delivering') {
        this.clearCountdown()
        void this.runLoop()
      }
    }, 1000)
  }

  private clearCountdown(): void {
    if (this.countdownTimer) clearInterval(this.countdownTimer)
    this.countdownTimer = null
  }

  private syncSession({ deferCompletion = false }: { deferCompletion?: boolean } = {}): void {
    if (!this.session || this.clearRequested) return
    this.sessionSnapshot.value = clone(this.session.snapshot)
    if (deferCompletion && this.session.snapshot.phase === 'completed') {
      this.phase.value = 'delivering'
      this.error.value = null
      void this.persistSession()
      return
    }
    this.phase.value = this.session.snapshot.phase
    this.error.value = this.session.snapshot.error
    if (this.lastSessionPhase !== this.phase.value) {
      this.lastSessionPhase = this.phase.value
      void Promise.resolve(
        this.adapter.onPhaseChange?.(this.phase.value, clone(this.sessionSnapshot.value)),
      ).catch(() => {})
    }
    void this.persistSession()
  }

  private screeningKey(accountId = this.adapter.accountId()): string {
    return `local:boss-helper:screening:v4:${accountId}`
  }

  private sessionKey(accountId = this.adapter.accountId()): string {
    return `local:boss-helper:delivery-session:v4:${accountId}`
  }

  private legacyCacheKeys(accountId = this.adapter.accountId()): string[] {
    return [
      `local:boss-helper:screening:v2:${accountId}`,
      `local:boss-helper:delivery-session:v2:${accountId}`,
      `local:boss-helper:screening:v3:${accountId}`,
      `local:boss-helper:delivery-session:v3:${accountId}`,
    ]
  }

  private async persistScreening(operationGeneration?: number): Promise<void> {
    if (!this.screening.value || this.clearRequested) return
    const generation = this.persistenceGeneration
    const snapshot = clone(this.screening.value)
    const key = this.screeningKey(snapshot.accountId)
    const write = this.screeningPersistence.then(async () => {
      if (
        generation !== this.persistenceGeneration ||
        this.clearRequested ||
        (operationGeneration != null && operationGeneration !== this.screeningOperationGeneration)
      ) {
        return
      }
      await this.adapter.storage.set(key, snapshot)
      if (
        generation !== this.persistenceGeneration ||
        this.clearRequested ||
        (operationGeneration != null && operationGeneration !== this.screeningOperationGeneration)
      ) {
        await this.adapter.storage.remove(key)
      }
    })
    this.screeningPersistence = write.catch(() => {})
    return write
  }

  private async persistSession(): Promise<void> {
    if (!this.sessionSnapshot.value || this.clearRequested) return
    const generation = this.persistenceGeneration
    const snapshot = clone(this.sessionSnapshot.value)
    const accountId =
      snapshot.accountId ??
      this.screening.value?.accountId ??
      this.restoredAccountId ??
      this.adapter.accountId()
    snapshot.accountId = accountId
    const key = this.sessionKey(accountId)
    const write = this.sessionPersistence.then(async () => {
      if (generation !== this.persistenceGeneration || this.clearRequested) return
      await this.adapter.storage.set(key, snapshot)
      if (generation !== this.persistenceGeneration || this.clearRequested) {
        await this.adapter.storage.remove(key)
      }
    })
    this.sessionPersistence = write.catch(() => {})
    return write
  }

  private async restore(accountId: string): Promise<void> {
    await Promise.all(
      this.legacyCacheKeys(accountId).map((key) => this.adapter.storage.remove(key)),
    )
    const jobs = this.jobs()
    const storedScreening = await this.adapter.storage.get<ScreeningSnapshot>(
      this.screeningKey(accountId),
    )
    if (
      storedScreening &&
      isScreeningSnapshotCurrent(
        storedScreening,
        accountId,
        this.adapter.settingsStore.settings,
        jobs,
      )
    ) {
      storedScreening.deliverySelections ??= {}
      this.screening.value = storedScreening
      this.phase.value = storedScreening.stage === 'advanced' ? 'ready' : 'idle'
    }

    const storedSession = await this.adapter.storage.get<DeliverySessionSnapshot>(
      this.sessionKey(accountId),
    )
    if (
      storedSession &&
      (!storedSession.accountId || storedSession.accountId === accountId) &&
      storedScreening?.stage === 'advanced' &&
      storedSession.screeningFingerprint ===
        `${storedScreening.configFingerprint}:${storedScreening.jobFingerprint}`
    ) {
      this.session = DeliverySession.restore(
        { ...storedSession, accountId },
        this.adapter.settingsStore.settings.delivery.maxConsecutiveFailures,
      )
      this.sessionSnapshot.value = clone(this.session.snapshot)
      this.phase.value = this.sessionSnapshot.value.phase
    }
  }
}
