import { Toast } from '@nuxt/ui/runtime/composables/useToast.js'
import { extendRef } from '@vueuse/core'
import { Reactive, ref } from 'vue'
import { Ref } from 'vue'

import type { BossHelperError } from '@/composables/useApplying/deliverError'
import { TaskResult, WorkflowData } from '@/composables/useApplying/type'
import type { DeliveryRuntime } from '@/composables/useDeliveryRuntime'
import type { SourceState } from '@/composables/useDeliveryRuntime'
import { ChatModel } from '@/composables/useModel/chatModel'
import { useSettings } from '@/composables/useSettings'
import { useStatistics } from '@/composables/useStatistics'
import { FormDataInput } from '@/types/formData'

import { initNetConf, NetConf } from './netConf'
import { Log, JobData, LogData } from './type'

export abstract class HelperContext<_C extends HelperContext<_C, T, S>, T, S> {
  netConf: Ref<NetConf | null>
  netConfTimer: ReturnType<typeof setInterval> | null = null
  sourceState = ref<SourceState>('unsupported')
  sourceError = ref<string | null>(null)
  workspaceOpen = ref(false)
  statistics: ReturnType<typeof useStatistics>

  chatModel: ChatModel
  deliveryRuntime!: DeliveryRuntime
  jobResultMaps: Reactive<Map<string, TaskResult>>

  abstract jobList: Ref<JobData[]>
  abstract jobMaps: Map<string, WorkflowData<T, S>>

  currentJob: Ref<string | null>
  _logs: Ref<Log[]>
  logs: {
    add: (job: JobData, err?: BossHelperError, logdata?: LogData, msg?: string) => void
    info: (title: string, message: string) => void
    clear: () => void
    value: Log[]
  }

  constructor() {
    this.statistics = useStatistics()
    this.currentJob = ref(null)
    this._logs = ref([])
    this.logs = extendRef(this._logs, {
      add: (job: JobData, err?: BossHelperError, logdata?: LogData, msg?: string) => {
        const state = !err ? 'success' : err.state
        const message = msg ?? (err ? err.message : undefined)
        this._logs.value.push({
          job,
          title: job.jobName,
          state,
          state_name: err?.name ?? '投递成功',
          message,
          data: logdata,
        })
      },
      info: (title: string, message: string) => {
        this._logs.value.push({
          title,
          state: 'info',
          state_name: '消息',
          message,
          data: undefined,
        })
      },
      clear: () => {
        this._logs.value = []
      },
    })

    this.chatModel = new ChatModel(this)

    this.jobResultMaps = reactive(new Map())
    this.netConf = ref(null)
  }

  abstract loadMoreJob(delay: Promise<any>): Promise<boolean>
  abstract onMount(): Promise<void>
  abstract sendMessage(data: WorkflowData<T, S>, msg: FormDataInput['value']): Promise<void>
  abstract get uid(): string
  abstract get userInfo(): {
    id: string
    name: string
    avatar: string
  }
  abstract get key(): string
  abstract get label(): string

  initNetConf() {
    void initNetConf()
      .then((data) => {
        this.netConf.value = data
      })
      .catch(() => {})
    if (!this.netConfTimer) {
      this.netConfTimer = setInterval(
        () => {
          void initNetConf()
            .then((data) => {
              this.netConf.value = data
            })
            .catch(() => {})
        },
        1000 * 60 * 5,
      )
    }
  }

  openWorkspace(): void {
    this.workspaceOpen.value = true
  }

  closeWorkspace(): void {
    this.workspaceOpen.value = false
  }

  async notification(
    msg: string,
    opt?: {
      notification?: typeof notification extends (
        message: string,
        options?: infer O,
      ) => Promise<any>
        ? O
        : never
      toast: Partial<Toast>
    },
  ) {
    const toast = useToast()
    if (useSettings().settings.delivery.notifications && document.visibilityState !== 'visible') {
      await notification(msg, opt?.notification)
    }
    toast.add({
      ...opt?.toast,
      title: msg,
    })
  }

  async onJobCardClick(_key: string) {
    throw new Error('Method not implemented.')
  }
}
