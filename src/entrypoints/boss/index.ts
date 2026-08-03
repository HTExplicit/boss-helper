import { ref } from 'vue'

import { defineUnlistedScript } from '#imports'
import {
  BossHelperError,
  LimitError,
  RateLimitError,
  UnknownDeliveryResultError,
  UnknownError,
} from '@/composables/useApplying/deliverError'
import { createLazyObject, isInitialized, WorkflowData } from '@/composables/useApplying/type'
import { DeliveryRuntime } from '@/composables/useDeliveryRuntime'
import { HelperContext, JobData } from '@/composables/useHelper'
import { useSettings } from '@/composables/useSettings'
import { getRootVue, useHookVueData, useHookVueFn } from '@/composables/useVue'
import { run } from '@/index'
import { counter } from '@/message'
import {
  evaluateAiScreening,
  evaluateMapScreening,
  generateAiGreeting,
} from '@/services/advancedScreening'
import { FormDataInput } from '@/types/formData'
import { renderTemplate } from '@/utils/ai'
import { logger } from '@/utils/logger'

import { GeekChatClientManager } from './chat'
import { convertBossJob } from './jobAdapter'
import { getBossData, getJobDetail, sendPublishReq, uploadImage } from './requests'
import { BossZpBossData, BossZpDetailData, BossZpJobItemData } from './types'

type BossJobData = {
  jobitem: BossZpJobItemData
  detail: BossZpDetailData
  boss: BossZpBossData
}

const initChange = useHookVueFn('#wrap .page-job-wrapper', 'pageChangeAction')
const initSearch = useHookVueFn('#wrap .page-job-wrapper,.job-recommend-main,.page-jobs-main', [
  'searchJobAction',
  'onSearch',
])

const JOB_DETAIL_MIN_INTERVAL_MS = 2500

function normalizeRoutePath(path: string): string {
  const pathname = path.split(/[?#]/, 1)[0] || '/'
  return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
}

function waitWithSignal(milliseconds: number, signal?: AbortSignal): Promise<void> {
  if (milliseconds <= 0) return Promise.resolve()
  if (signal?.aborted) {
    return Promise.reject(signal.reason ?? new DOMException('岗位来源已切换', 'AbortError'))
  }
  return new Promise((resolve, reject) => {
    const finish = (error?: unknown): void => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      if (error) reject(error)
      else resolve()
    }
    const onAbort = (): void =>
      finish(signal?.reason ?? new DOMException('岗位来源已切换', 'AbortError'))
    const timer = setTimeout(() => finish(), milliseconds)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

export class BossHelperCtx extends HelperContext<BossHelperCtx, BossJobData, {}> {
  label = 'Boss直聘'
  key = 'boss'

  geek: GeekChatClientManager | null = null

  _page = ref({ page: 1, pageSize: 15 })
  _pageHasMore = ref(true)
  _pageChange: (value: number) => void = (_value: number) => {
    throw new Error('pageChange is undefined')
  }
  _jobList: Ref<BossZpJobItemData[]>
  _jobDataMap: Map<string, BossJobData>

  rootVue: any = null
  jobMaps: Map<string, WorkflowData<BossJobData, {}>>
  jobList: Ref<JobData[]>
  private sourceGeneration = 0
  private sourceQueue: Promise<void> = Promise.resolve()
  private sourceController: AbortController | null = null
  private sourceCleanups: Array<() => void> = []
  private jobRefreshQueue: Promise<void> = Promise.resolve()
  private detailLoads = new Map<string, Promise<void>>()
  private detailRequestQueue: Promise<void> = Promise.resolve()
  private lastDetailRequestStartedAt = 0
  private geekPromise: Promise<GeekChatClientManager> | null = null
  private routeHookInstalled = false
  private activeSourcePath: string | null = null
  private activeAccountId: string | null = null

  constructor() {
    const jobList = ref<JobData[]>([])
    const _jobList = ref<BossZpJobItemData[]>([])
    const _jobListMap = new Map<string, BossJobData>()

    super()

    this.jobList = jobList
    this._jobList = _jobList
    this._jobDataMap = _jobListMap

    this.jobMaps = reactive(new Map())
    const settingsStore = useSettings()
    this.deliveryRuntime = new DeliveryRuntime({
      accountId: () => this.uid,
      deliveredToday: () => this.statistics.todayData.success,
      jobs: this.jobList,
      sourceState: this.sourceState,
      storage: settingsStore.storage,
      settingsStore,
      loadDetails: async (job) => {
        await this.onJobCardClick(job.key)
        const data = this.jobMaps.get(job.key)
        if (!data || !isInitialized(data.rawData.detail)) {
          throw new Error('岗位详情未初始化')
        }
        const detail = data.rawData.detail
        return {
          jobDescription: typeof job.jobDescription === 'string' ? job.jobDescription : '',
          fullAddress: typeof job.address === 'string' ? job.address : '',
          recruiterTitle: typeof job.boss.title === 'string' ? job.boss.title : '',
          activeTime: job.activeTime,
          isGoldHr: String(detail.bossInfo.avatarStickerUrl ?? '').includes(
            '492b4ca74ee6ee7bfecf8d0d363780c68ad8b582857d894c8eae833b21840fb6',
          ),
        }
      },
      loadNextPage: (waitSeconds) =>
        this.loadMoreJob(
          new Promise((resolve) => setTimeout(resolve, Math.max(0, waitSeconds) * 1000)),
        ),
      evaluateMap: (job, details) => evaluateMapScreening(job, details, settingsStore.settings),
      evaluateAi: async (job, details) => {
        const result = await evaluateAiScreening(job, details, settingsStore.settings)
        const data = this.jobMaps.get(job.key)
        if (data) this.chatModel.recordText(data, 'assistant', `AI 筛选：${result.reason}`)
        return result
      },
      postDelivery: async (job) => {
        const rawData = this._jobDataMap.get(job.key)
        if (!rawData) throw new Error('岗位原始数据不存在')
        return sendPublishReq({
          securityId: rawData.jobitem.securityId,
          encryptJobId: rawData.jobitem.encryptJobId,
        })
      },
      classifyError: (error) => {
        if (error instanceof LimitError) return 'quota'
        if (error instanceof RateLimitError) return 'rate-limit'
        if (error instanceof UnknownDeliveryResultError) return 'unknown'
        return 'ordinary'
      },
      onStart: (job) => {
        this.currentJob.value = job.key
        this.jobResultMaps.set(job.key, { status: 'request', msg: '正在投递' })
      },
      onSuccess: async (job) => {
        this.statistics.todayData.total += 1
        this.statistics.todayData.success += 1
        this.jobResultMaps.set(job.key, { status: 'success', msg: '投递成功' })
        this.logs.add(job)
        const currentSettings = settingsStore.settings
        const greeting = currentSettings.message
        if (!currentSettings.ai.greetingEnabled && !greeting.customGreetingEnabled) return

        const data = this.jobMaps.get(job.key)
        if (!data) return
        try {
          await this.onJobCardClick(job.key)
          data.rawData.boss = await getBossData({
            securityId: data.rawData.jobitem.securityId,
            encryptUserId: this.uid,
          })
          let message = currentSettings.ai.greetingEnabled
            ? await generateAiGreeting(
                {
                  jobName: job.jobName,
                  companyName: job.brand.name,
                  recruiterTitle: job.boss.title,
                },
                currentSettings,
              )
            : greeting.customGreeting
          if (currentSettings.ai.greetingEnabled) {
            this.chatModel.recordText(data, 'greetings', message)
          }
          if (greeting.greetingVariables) {
            message = renderTemplate(message, { ...data, jobData: job })
          }
          if (greeting.sendDelaySeconds > 0) {
            await new Promise((resolve) => setTimeout(resolve, greeting.sendDelaySeconds * 1000))
          }
          await this.sendMessage(data, message)
        } catch (error) {
          this.logs.add(
            job,
            error instanceof BossHelperError
              ? error
              : new UnknownError(error instanceof Error ? error.message : String(error)),
            undefined,
            '岗位已投递成功，但自定义招呼语发送失败',
          )
        }
      },
      onFailure: (job, error) => {
        this.statistics.todayData.total += 1
        const kind = error instanceof BossHelperError ? error.state : 'error'
        this.jobResultMaps.set(job.key, {
          status: kind === 'warning' ? 'warn' : 'error',
          msg: error instanceof Error ? error.message : String(error),
        })
        this.logs.add(
          job,
          error instanceof BossHelperError
            ? error
            : new UnknownError(error instanceof Error ? error.message : String(error)),
        )
      },
      onPhaseChange: (phase, snapshot) => {
        if (phase === 'completed') {
          void this.notification(
            `投递完成：成功 ${snapshot.successCount}，失败 ${snapshot.failureCount}`,
          )
        } else if (phase === 'paused' && snapshot.pauseReason !== '用户暂停') {
          void this.notification(snapshot.pauseReason ?? '投递已暂停')
        } else if (phase === 'error') {
          void this.notification(snapshot.error ?? '投递任务发生错误')
        }
      },
    })
  }

  get uid() {
    // return window?.Cookie.get('bst') // token ?
    if (!window._PAGE.encryptUserId) {
      useToast().add({
        color: 'error',
        title: '未获取到用户ID，可能会出现奇怪bug, 请尝试刷新页面或反馈',
      })
    }
    return window._PAGE.encryptUserId
  }

  get userInfo() {
    return {
      id: window._PAGE.encryptUserId,
      name: window._PAGE.showName ?? window._PAGE.name,
      avatar: window._PAGE.largeAvatar ?? window._PAGE.tinyAvatar ?? '',
    }
  }

  static async new() {
    const ctx = new BossHelperCtx()
    await Promise.all([useSettings().init(), ctx.statistics.updateStatistics()])
    return ctx
  }

  async loadMoreJob(delay: Promise<any>): Promise<boolean> {
    if (!this._pageHasMore.value) return false
    try {
      const oldLen = this._jobList.value.length
      const oldFirstJobId = this._jobList.value[0]?.encryptJobId ?? ''

      this._pageChange(this._page.value.page + 1)
      await delay
      await this.jobRefreshQueue
      const currentFirstJobId = this._jobList.value[0]?.encryptJobId ?? ''
      if (
        (location.href.includes('/web/geek/job-recommend') ||
          location.href.includes('/web/geek/jobs')) &&
        oldLen === this._jobList.value.length &&
        oldFirstJobId === currentFirstJobId
      ) {
        logger.error('翻页: 内容无变化')
        return false
      }
    } catch (err) {
      logger.error('翻页: 下一页错误', err)
      return false
    }
    return true
  }

  async sendMessage(data: WorkflowData<BossJobData, {}>, msgs: FormDataInput['value']) {
    logger.info('发送消息', { jobKey: data.jobData.key, msg: msgs })

    const geek = await this.ensureGeek()
    const stanza = {
      uid: Number(data.rawData.boss.data.bossId),
      friendSource: data.rawData.detail.bossInfo.bossSource ?? 0,
      encryptUid: data.rawData.jobitem.encryptBossId,
      encryptGid: '',
      clientMid: Date.now(),
    }
    if (typeof msgs === 'string') {
      msgs = [{ type: 'text', content: msgs }]
    }
    for (const msg of msgs) {
      var m
      // Each chat message needs its own client id; reusing one makes later messages look duplicated.
      stanza.clientMid = Date.now()
      if (msg.type === 'image') {
        const response = await counter.getImage(msg.image)
        if (!response.success) {
          throw new Error('图片未上传或已过期')
        }
        const u8Array = new Uint8Array(response.buffer)
        const file = new File([u8Array.buffer], response.name, { type: response.type })
        const img = await uploadImage(data.rawData.boss.data.securityId, file)

        m = geek.msgBuilder.createImageMessage(stanza, {
          content: {
            iid: 0,
            ...img,
          },
        })
      } else if (msg.type === 'text') {
        m = geek.msgBuilder.createTextMessage(stanza, {
          text: msg.content,
        })
      } else {
        throw new Error('不支持的消息类型:' + msg['type'])
      }
      geek.client.publish('chat', geek.msgBuilder.encode(m), {
        qos: 1,
        retain: true,
      })
      await new Promise((resolve) => setTimeout(resolve, 1500))
    }
  }

  async onMount(path = location.pathname): Promise<void> {
    path = normalizeRoutePath(path)
    this.activeSourcePath = path
    const generation = ++this.sourceGeneration
    this.sourceController?.abort(new DOMException('岗位来源已切换', 'AbortError'))
    const controller = new AbortController()
    this.sourceController = controller
    this.sourceQueue = this.sourceQueue
      .catch(() => {})
      .then(() => this.bindSource(path, generation, controller.signal))
    return this.sourceQueue
  }

  async observeRoutes(): Promise<void> {
    if (this.routeHookInstalled) return
    this.routeHookInstalled = true
    window.addEventListener('popstate', () => {
      this.handleObservedRoute(location.pathname)
    })
    try {
      this.rootVue ??= await getRootVue()
      this.rootVue.$router?.afterHooks?.push((to: { path: string }) => {
        this.handleObservedRoute(to.path)
      })
    } catch (error) {
      logger.warn('路由监听初始化失败', error)
    }
  }

  private handleObservedRoute(path: string): void {
    const normalized = normalizeRoutePath(path)
    if (normalized === this.activeSourcePath) return
    void this.onMount(normalized)
  }

  private handleObservedAccount(accountId: string, path: string): boolean {
    if (!accountId) return false
    if (this.activeAccountId == null) {
      this.activeAccountId = accountId
      return false
    }
    if (this.activeAccountId === accountId) return false
    this.activeAccountId = accountId
    void this.onMount(path)
    return true
  }

  private isSupportedRoute(path: string): boolean {
    return path.includes('/web/geek/job-recommend') || path.includes('/web/geek/jobs')
  }

  private async bindSource(path: string, generation: number, signal: AbortSignal): Promise<void> {
    this.releaseSourceBindings('岗位来源已切换')
    if (generation !== this.sourceGeneration) return
    this.sourceError.value = null
    this.jobList.value = []
    this.jobMaps.clear()
    this._jobDataMap.clear()

    if (!this.isSupportedRoute(path)) {
      this.sourceState.value = 'unsupported'
      await this.queueJobsChanged(generation)
      return
    }

    this.sourceState.value = 'loading'
    try {
      this.rootVue ??= await getRootVue(signal)
      await this._initPage(signal)
      await this._initPageChange(signal)
      await this._initJobList(generation, signal)
      if (generation !== this.sourceGeneration) return
      this.sourceState.value = this.jobList.value.length > 0 ? 'ready' : 'empty'
    } catch (error) {
      if (generation !== this.sourceGeneration) return
      this.releaseSourceBindings('岗位来源初始化失败')
      this.sourceState.value = 'error'
      this.sourceError.value = error instanceof Error ? error.message : String(error)
      logger.error('岗位来源初始化失败', error)
    }
  }

  private releaseSourceBindings(reason: string): void {
    for (const cleanup of this.sourceCleanups.splice(0)) cleanup()
    this.detailLoads.clear()
    logger.debug('岗位来源绑定已释放', reason)
  }

  private async ensureGeek(): Promise<GeekChatClientManager> {
    if (this.geek) return this.geek
    if (!this.geekPromise) {
      this.geekPromise = (async () => {
        const geek = new GeekChatClientManager()
        await geek.connect()
        this.geek = geek
        return geek
      })().finally(() => {
        this.geekPromise = null
      })
    }
    return this.geekPromise
  }

  async onJobCardClick(key: string): Promise<void> {
    const existing = this.detailLoads.get(key)
    if (existing) return existing
    const generation = this.sourceGeneration
    const loading = this.loadJobDetails(key, generation).finally(() => {
      if (this.detailLoads.get(key) === loading) this.detailLoads.delete(key)
    })
    this.detailLoads.set(key, loading)
    return loading
  }

  private async loadJobDetails(key: string, generation: number): Promise<void> {
    const job = this.jobMaps.get(key)
    if (!job) throw new Error('岗位数据不存在')
    if (isInitialized(job.rawData.detail)) return

    const signal = this.sourceController?.signal
    const detail = await this.queueJobDetailRequest(
      () =>
        getJobDetail(
          {
            securityId: job.rawData.jobitem.securityId,
            lid: job.rawData.jobitem.lid,
          },
          signal,
        ),
      signal,
    )
    if (generation !== this.sourceGeneration) throw new Error('岗位来源已切换')

    job.rawData.detail = detail
    const targetJob = job.jobData
    targetJob.activeTime = Number.isFinite(detail.brandComInfo.activeTime)
      ? detail.brandComInfo.activeTime
      : undefined
    targetJob.activeTimeStr =
      typeof detail.bossInfo.activeTimeDesc === 'string' ? detail.bossInfo.activeTimeDesc : ''
    targetJob.jobDescription =
      typeof detail.jobInfo.postDescription === 'string' ? detail.jobInfo.postDescription : ''
    targetJob.city =
      typeof detail.jobInfo.locationName === 'string' ? detail.jobInfo.locationName : ''
    targetJob.address = typeof detail.jobInfo.address === 'string' ? detail.jobInfo.address : ''
    targetJob.addressCoords =
      Number.isFinite(detail.jobInfo.longitude) && Number.isFinite(detail.jobInfo.latitude)
        ? [detail.jobInfo.longitude, detail.jobInfo.latitude]
        : undefined
    targetJob.boss = {
      ...targetJob.boss,
      isOnline: detail.bossInfo.bossOnline,
      isCertificated: detail.bossInfo.certificated,
    }
    targetJob.brand = {
      ...targetJob.brand,
      labels: detail.brandComInfo.labels,
      introduce: detail.brandComInfo.introduce,
      stageName: detail.brandComInfo.stageName,
    }
    this.jobMaps.set(key, job)
  }

  private queueJobDetailRequest<T>(request: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    const queued = this.detailRequestQueue
      .catch(() => {})
      .then(async () => {
        const wait = Math.max(
          0,
          JOB_DETAIL_MIN_INTERVAL_MS - (Date.now() - this.lastDetailRequestStartedAt),
        )
        await waitWithSignal(wait, signal)
        if (signal?.aborted) {
          throw signal.reason ?? new DOMException('岗位来源已切换', 'AbortError')
        }
        this.lastDetailRequestStartedAt = Date.now()
        return request()
      })
    this.detailRequestQueue = queued.then(
      () => undefined,
      () => undefined,
    )
    return queued
  }
  async _initJobList(generation: number, signal?: AbortSignal): Promise<void> {
    const cleanup = await useHookVueData<BossZpJobItemData[]>(
      '#wrap .page-job-wrapper,.job-recommend-main,.page-jobs-main',
      'jobList',
      this._jobList,
      (items) => {
        if (generation !== this.sourceGeneration) return
        if (this.handleObservedAccount(window._PAGE.encryptUserId ?? '', location.pathname)) {
          return
        }
        const activeKeys = new Set<string>()
        this.jobList.value = items.map((item) => {
          const job = convertBossJob(item)
          activeKeys.add(job.key)
          let jobData = this._jobDataMap.get(job.key)
          if (jobData) {
            jobData = {
              ...jobData,
              jobitem: item,
            }
          } else {
            jobData = {
              jobitem: item,
              detail: createLazyObject('岗位详情获取'),
              boss: createLazyObject('Boss信息获取'),
            }
          }
          this._jobDataMap.set(job.key, jobData)

          return job
        })

        for (const key of [...this._jobDataMap.keys()]) {
          if (!activeKeys.has(key)) this._jobDataMap.delete(key)
        }
        this.jobMaps.clear()
        this.jobList.value.forEach((job) => {
          this.jobMaps.set(job.key, {
            jobData: job,
            rawData: this._jobDataMap.get(job.key)!,
            state: {},
          })
        })
        this.sourceState.value = this.jobList.value.length > 0 ? 'ready' : 'empty'
        void this.queueJobsChanged(generation)
      },
    )(signal)
    this.sourceCleanups.push(cleanup)
    await this.jobRefreshQueue
  }

  private queueJobsChanged(generation: number): Promise<void> {
    this.jobRefreshQueue = this.jobRefreshQueue
      .catch(() => {})
      .then(async () => {
        if (generation !== this.sourceGeneration) return
        await this.deliveryRuntime.handleJobsChanged()
      })
      .catch((error) => {
        if (generation !== this.sourceGeneration) return
        this.sourceState.value = 'error'
        this.sourceError.value = error instanceof Error ? error.message : String(error)
        throw error
      })
    return this.jobRefreshQueue
  }

  async _initPage(signal?: AbortSignal): Promise<void> {
    this.sourceCleanups.push(
      await useHookVueData(
        '#wrap .page-job-wrapper,.job-recommend-main,.page-jobs-main',
        'pageVo',
        this._page,
      )(signal),
    )
    this.sourceCleanups.push(
      await useHookVueData(
        '#wrap .page-job-wrapper,.job-recommend-main,.page-jobs-main',
        'hasMore',
        this._pageHasMore,
      )(signal),
    )
  }

  async _initPageChange(signal?: AbortSignal): Promise<void> {
    const pageChange =
      location.href.includes('/web/geek/job-recommend') || location.href.includes('/web/geek/jobs')
        ? await initSearch(signal)
        : await initChange(signal)
    this._pageChange = pageChange
  }
}

// function shouldCaptureChatSocket(url: string | URL | undefined) {
//   return url != null && url.toString().includes('chatws')
// }

// function hookChatSocket() {
//   const NativeWebSocket = window.WebSocket
//   const HOOK_SYMBOL = Symbol('__IS_HOOKED__')

//   if (!(NativeWebSocket as any)[HOOK_SYMBOL]) {
//     window.WebSocket = new Proxy(NativeWebSocket, {
//       construct(target, args, newTarget) {
//         const socket = Reflect.construct(target, args, newTarget)

//         const [url] = args as [string | URL | undefined, string | string[] | undefined]

//         if (!shouldCaptureChatSocket(url)) {
//           return socket
//         }
//         BossHelperCtx.setSocket(socket)
//         socket.addEventListener('open', () => {
//           BossHelperCtx.setSocket(socket)
//         })
//         socket.addEventListener('close', () => {
//           BossHelperCtx.setSocket(null)
//         })

//         return socket
//       },
//     }) as typeof WebSocket

//     Object.defineProperty(window.WebSocket, HOOK_SYMBOL, {
//       value: true,
//       enumerable: false,
//       writable: false,
//       configurable: false,
//     })
//   }
// }

type BossHelperWindow = Window & {
  __bossHelperBootstrapV4__?: Promise<void>
}

export async function bootstrapBossHelper(): Promise<void> {
  const scope = window as BossHelperWindow
  if (scope.__bossHelperBootstrapV4__) return scope.__bossHelperBootstrapV4__

  const bootstrap = (async () => {
    const bossHelpCtx = await BossHelperCtx.new()
    bossHelpCtx.initNetConf()
    await run(bossHelpCtx)
    void bossHelpCtx.observeRoutes()
  })()
  scope.__bossHelperBootstrapV4__ = bootstrap

  try {
    await bootstrap
  } catch (error) {
    if (scope.__bossHelperBootstrapV4__ === bootstrap) {
      delete scope.__bossHelperBootstrapV4__
    }
    throw error
  }
}

export default defineUnlistedScript(bootstrapBossHelper)
