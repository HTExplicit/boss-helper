import { computed, reactive, ref, shallowRef } from 'vue'

import type { JobData, Log } from '@/composables/useHelper'
import type { Message } from '@/composables/useModel/chatModel'
import type { DeliveryPhase, DeliverySessionSnapshot } from '@/domain/delivery'
import type {
  FilterDecision,
  FilterResult,
  ReviewResolution,
  ScreeningSnapshot,
} from '@/domain/filtering'

export type PreviewScenario =
  | 'source'
  | 'empty'
  | 'config'
  | 'review'
  | 'confirm'
  | 'running'
  | 'completed'
  | 'error'
  | 'settings'
  | 'ai'

const now = Date.now()

export const previewJobs: JobData[] = [
  {
    key: 'job-frontend',
    link: '#frontend',
    jobName: '高级前端工程师',
    positionName: '高级前端工程师',
    jobDescription: '负责 Vue 3 与 TypeScript 中后台产品研发，推动前端工程化。',
    jobId: 'job-frontend',
    brandId: 'brand-atlas',
    bossId: 'boss-lin',
    contact: false,
    experienceName: '3-5年',
    degreeName: '本科',
    salary: '20-30K·14薪',
    city: '上海',
    address: '上海市徐汇区漕河泾',
    showSkills: ['Vue', 'TypeScript', '工程化'],
    jobLabels: ['3-5年', '本科'],
    skills: ['Vue', 'TypeScript', 'Vite'],
    welfareList: ['年终奖', '补充医疗'],
    activeTime: now - 1000 * 60 * 20,
    activeTimeStr: '刚刚活跃',
    boss: {
      name: '林女士',
      title: '技术招聘负责人',
      avatar: '',
      certificated: true,
      isOnline: true,
    },
    brand: {
      name: '远望科技',
      logo: '',
      scale: '500-999人',
      industry: '互联网',
      stageName: 'B轮',
      introduce: '',
      labels: [],
    },
  },
  {
    key: 'job-platform',
    link: '#platform',
    jobName: '前端平台工程师',
    positionName: '前端平台工程师',
    jobDescription: '建设低代码平台和组件体系，负责性能与稳定性。',
    jobId: 'job-platform',
    brandId: 'brand-cloud',
    bossId: 'boss-zhou',
    contact: false,
    experienceName: '5-10年',
    degreeName: '本科',
    salary: '25-35K',
    city: '上海',
    address: '上海市浦东新区张江',
    showSkills: ['React', 'Node.js', '低代码'],
    jobLabels: ['5-10年', '本科'],
    skills: ['React', 'Node.js'],
    welfareList: ['股票期权'],
    activeTime: now - 1000 * 60 * 60 * 24 * 3,
    activeTimeStr: '3日内活跃',
    boss: {
      name: '周先生',
      title: '研发总监',
      avatar: '',
      certificated: true,
      isOnline: false,
    },
    brand: {
      name: '云帆智能',
      logo: '',
      scale: '100-499人',
      industry: '人工智能',
      stageName: 'C轮',
      introduce: '',
      labels: [],
    },
  },
  {
    key: 'job-design',
    link: '#design',
    jobName: 'UI 设计师',
    positionName: 'UI 设计师',
    jobDescription: '负责移动端视觉设计。',
    jobId: 'job-design',
    brandId: 'brand-studio',
    bossId: 'boss-wang',
    contact: true,
    experienceName: '1-3年',
    degreeName: '大专',
    salary: '12-18K',
    city: '上海',
    address: '上海市静安区',
    showSkills: ['Figma'],
    jobLabels: ['1-3年', '大专'],
    skills: ['Figma'],
    welfareList: [],
    activeTimeStr: '本月活跃',
    boss: {
      name: '王女士',
      title: 'HR',
      avatar: '',
      certificated: true,
      isOnline: true,
    },
    brand: {
      name: '新象工作室',
      logo: '',
      scale: '20-99人',
      industry: '文化传媒',
      stageName: '未融资',
      introduce: '',
      labels: [],
    },
  },
]

function decision(
  jobKey: string,
  ruleId: FilterDecision['ruleId'],
  result: FilterResult,
  reason: string,
): FilterDecision {
  const names: Partial<Record<FilterDecision['ruleId'], string>> = {
    'job-direction': '岗位方向',
    salary: '薪资',
    contacted: '已沟通岗位',
  }
  return {
    jobKey,
    ruleId,
    ruleName: names[ruleId] ?? ruleId,
    result,
    reason,
    decidedAt: now,
  }
}

function createScreening(): ScreeningSnapshot {
  return reactive({
    accountId: 'preview-account',
    configRevision: 1,
    configFingerprint: 'preview-config',
    jobFingerprint: 'preview-jobs',
    stage: 'advanced',
    createdAt: now,
    decisions: {
      'job-frontend': [
        decision('job-frontend', 'job-direction', 'pass', '标题命中“前端”'),
        decision('job-frontend', 'salary', 'pass', '最高工资 30K 不低于期望起薪 20K'),
      ],
      'job-platform': [
        decision('job-platform', 'job-direction', 'pass', '标题命中“前端”'),
        decision('job-platform', 'salary', 'pass', '最高工资 35K 不低于期望起薪 20K'),
        decision('job-platform', 'contacted', 'review', '招聘者活跃信息需要人工确认'),
      ],
      'job-design': [
        decision('job-design', 'job-direction', 'exclude', '岗位方向不匹配'),
        decision('job-design', 'salary', 'exclude', '最高工资 18K 低于期望起薪 20K'),
      ],
    },
    results: {
      'job-frontend': 'pass',
      'job-platform': 'review',
      'job-design': 'exclude',
    },
    statistics: { pass: 1, review: 1, exclude: 1, error: 0 },
    configurationErrors: [],
    reviewOverrides: {},
    deliverySelections: { 'job-frontend': true },
    primaryReasons: [
      { ruleId: 'job-direction', ruleName: '岗位方向', result: 'exclude', count: 1 },
      { ruleId: 'salary', ruleName: '薪资', result: 'exclude', count: 1 },
    ],
  })
}

function session(phase: DeliveryPhase): DeliverySessionSnapshot {
  const processed = phase === 'completed' ? 2 : phase === 'delivering' ? 1 : 0
  return reactive({
    sessionId: 'preview-session',
    screeningFingerprint: 'preview-config:preview-jobs',
    phase,
    jobKeys: ['job-frontend', 'job-platform'],
    currentIndex: Math.min(processed, 1),
    currentJobKey: phase === 'completed' ? null : previewJobs[Math.min(processed, 1)]!.key,
    successCount: processed,
    failureCount: 0,
    consecutiveFailures: 0,
    processedCount: processed,
    progress: phase === 'completed' ? 100 : phase === 'delivering' ? 50 : 0,
    countdownRemaining: phase === 'countdown' ? 3 : 0,
    pauseReason: phase === 'paused' ? '已由用户暂停' : null,
    error: null,
    createdAt: now - 90_000,
    updatedAt: now,
  })
}

function effectiveResult(snapshot: ScreeningSnapshot, key: string): FilterResult | undefined {
  const original = snapshot.results[key]
  return original === 'review' ? (snapshot.reviewOverrides[key] ?? 'review') : original
}

function aiState(status: 'ready' | 'streaming' | 'error' = 'ready') {
  const messages = shallowRef<Message[]>([
    {
      id: 'preview-jd',
      role: 'system',
      uiRole: 'jd',
      parts: [{ type: 'text', text: '高级前端工程师 · 20-30K · Vue 3 / TypeScript' }],
    },
    {
      id: 'preview-filter',
      role: 'assistant',
      uiRole: 'filtering',
      parts: [
        {
          type: 'text',
          text: '{"negative":[],"positive":[{"reason":"岗位方向匹配","score":5},{"reason":"最高薪资达到期望起薪","score":4}]}',
        },
      ],
      side: 'right',
    },
  ])
  return {
    messagesRef: messages,
    statusRef: shallowRef(status === 'error' ? 'error' : status),
    errorRef: shallowRef(status === 'error' ? new Error('模型服务返回超时') : undefined),
  }
}

export function createPreviewHelper(scenario: PreviewScenario) {
  const sourceState = ref(
    scenario === 'source' ? 'unsupported' : scenario === 'empty' ? 'empty' : 'ready',
  )
  const phase = ref<DeliveryPhase>(
    scenario === 'running'
      ? 'delivering'
      : scenario === 'completed'
        ? 'completed'
        : scenario === 'error'
          ? 'error'
          : scenario === 'confirm'
            ? 'confirming'
            : scenario === 'review' || scenario === 'ai'
              ? 'ready'
              : 'idle',
  )
  const screening = ref<ScreeningSnapshot | null>(
    ['review', 'confirm', 'running', 'completed', 'ai'].includes(scenario)
      ? createScreening()
      : null,
  )
  const screeningStale = ref(false)
  const confirmationOpen = ref(scenario === 'confirm')
  const sessionSnapshot = ref<DeliverySessionSnapshot | null>(
    ['confirm', 'running', 'completed'].includes(scenario) ? session(phase.value) : null,
  )
  const jobList = ref(sourceState.value === 'ready' ? previewJobs : [])
  const runtimeError = ref(
    scenario === 'error' ? '岗位详情连续加载失败，任务已安全停止。请检查页面连接后重试。' : null,
  )

  const selectedJobKeys = computed(() => {
    const value = screening.value
    if (!value) return []
    return jobList.value
      .map((job) => job.key)
      .filter(
        (key) => effectiveResult(value, key) === 'pass' && value.deliverySelections[key] !== false,
      )
  })
  const counts = computed(() => {
    const value = screening.value
    const results = value
      ? jobList.value.map((job) => effectiveResult(value, job.key)).filter(Boolean)
      : []
    return {
      passed: results.filter((result) => result === 'pass').length,
      review: results.filter((result) => result === 'review').length,
      excluded: results.filter((result) => result === 'exclude').length,
      errored: results.filter((result) => result === 'error').length,
      selected: selectedJobKeys.value.length,
      succeeded: sessionSnapshot.value?.successCount ?? 0,
      failed: sessionSnapshot.value?.failureCount ?? 0,
    }
  })

  const runtime = {
    phase,
    screening,
    screeningStale,
    screeningProgress: ref(
      scenario === 'config'
        ? null
        : {
            stage: 'details',
            total: 3,
            completed: 2,
            currentJobName: '前端平台工程师',
            cancelling: false,
          },
    ),
    confirmationOpen,
    sessionSnapshot,
    error: runtimeError,
    counts,
    selectedJobKeys,
    visibleJobs: computed(() => jobList.value),
    remainingDeliveryAllowance: computed(() => 118 - (sessionSnapshot.value?.successCount ?? 0)),
    canStartDelivery: computed(
      () => phase.value === 'ready' && !screeningStale.value && selectedJobKeys.value.length > 0,
    ),
    canStartScreening: computed(() => phase.value === 'idle' || phase.value === 'ready'),
    canEditSelection: computed(() => ['ready', 'reviewing', 'paused'].includes(phase.value)),
    jobsForResult(result: FilterResult) {
      const value = screening.value
      if (!value) return []
      return jobList.value.filter((job) => effectiveResult(value, job.key) === result)
    },
    decisionFor(key: string) {
      return (
        screening.value?.decisions[key]?.find((item) => item.result !== 'pass') ??
        screening.value?.decisions[key]?.[0] ??
        null
      )
    },
    decisionsFor(key: string) {
      return screening.value?.decisions[key] ?? []
    },
    isJobSelected(key: string) {
      return selectedJobKeys.value.includes(key)
    },
    async setJobSelected(key: string, selected: boolean) {
      if (screening.value) screening.value.deliverySelections[key] = selected
    },
    async setJobsSelected(keys: string[], selected: boolean) {
      if (!screening.value) return
      for (const key of keys) screening.value.deliverySelections[key] = selected
    },
    async resolveReview(key: string, resolution: ReviewResolution) {
      if (!screening.value) return
      screening.value.reviewOverrides[key] = resolution
      screening.value.deliverySelections[key] = resolution === 'pass'
    },
    async clearReview(key: string) {
      if (!screening.value) return
      delete screening.value.reviewOverrides[key]
      delete screening.value.deliverySelections[key]
    },
    async preScreen() {
      phase.value = 'screening'
      runtime.screeningProgress.value = {
        stage: 'details',
        total: jobList.value.length,
        completed: 1,
        currentJobName: jobList.value[1]?.jobName,
        cancelling: false,
      }
      await new Promise((resolve) => setTimeout(resolve, 350))
      screening.value = createScreening()
      phase.value = 'ready'
      runtime.screeningProgress.value = null
    },
    cancelScreening() {
      runtime.screeningProgress.value = runtime.screeningProgress.value
        ? { ...runtime.screeningProgress.value, cancelling: true }
        : null
      phase.value = 'idle'
    },
    requestDelivery() {
      phase.value = 'confirming'
      sessionSnapshot.value = session('confirming')
      confirmationOpen.value = true
    },
    cancelConfirmation() {
      confirmationOpen.value = false
      phase.value = 'ready'
    },
    confirmDelivery() {
      confirmationOpen.value = false
      phase.value = 'countdown'
      sessionSnapshot.value = session('countdown')
    },
    cancelCountdown() {
      phase.value = 'ready'
    },
    pause() {
      phase.value = 'paused'
      sessionSnapshot.value = session('paused')
    },
    resume() {
      phase.value = 'delivering'
      sessionSnapshot.value = session('delivering')
    },
    terminate() {
      phase.value = 'completed'
      sessionSnapshot.value = session('completed')
    },
    continueAfterReview() {
      phase.value = 'delivering'
    },
    async clearCachedState() {
      screening.value = null
      sessionSnapshot.value = null
      phase.value = 'idle'
      runtimeError.value = null
    },
  }

  const logsRef = ref<Log[]>([
    {
      job: previewJobs[0],
      title: '高级前端工程师',
      state: 'success',
      state_name: '投递成功',
      message: '已收到 BOSS 成功确认',
    },
    {
      job: previewJobs[1],
      title: '前端平台工程师',
      state: 'warning',
      state_name: '待复核',
      message: '招聘者活跃时间需要人工确认',
    },
    {
      title: '自动翻页',
      state: 'info',
      state_name: '消息',
      message: '已按相同配置读取下一页岗位',
    },
  ])
  const chatStates = new Map<string, ReturnType<typeof aiState>>()
  if (scenario === 'ai') chatStates.set('job-frontend', aiState('ready'))

  const workspaceOpen = ref(true)
  return {
    netConf: ref(null),
    sourceState,
    sourceError: ref(scenario === 'source' ? null : null),
    workspaceOpen,
    jobList,
    jobMaps: new Map(previewJobs.map((job) => [job.key, { jobData: job }])),
    jobResultMaps: reactive(new Map()),
    currentJob: ref(scenario === 'ai' ? 'job-frontend' : null),
    deliveryRuntime: runtime,
    statistics: {
      todayData: reactive({ total: 6, success: 4, repeat: 1, activityFilter: 0, tasks: {} }),
      statisticsData: ref([{ date: '2026-07-30', total: 12, success: 9 }]),
    },
    chatModel: {
      jobs: ref(scenario === 'ai' ? ['job-frontend'] : []),
      states: chatStates,
    },
    logs: {
      get value() {
        return logsRef.value
      },
      clear() {
        logsRef.value = []
      },
      add() {},
      info() {},
    },
    userInfo: { id: 'preview-account', name: '产品体验账号', avatar: '' },
    openWorkspace() {
      workspaceOpen.value = true
    },
    closeWorkspace() {
      workspaceOpen.value = false
    },
    async onMount() {
      sourceState.value = 'ready'
      jobList.value = previewJobs
    },
    async onJobCardClick() {},
  }
}
